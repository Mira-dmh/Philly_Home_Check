# data_processing: build the final cleaned files (set B) from the originals

These scripts turn the raw files in `data/original/` into **set B**, the team's
separately cleaned files that were loaded into AWS RDS (`5500 final/Cleaned/`).
The property rules come from May's script on `main`,
`scripts/preprocess_properties.py`. The other datasets were reconstructed by
comparing the originals with set B and checking column-by-column with
`verify_against_B.py`.

> The output is not `data/cleaned/` (that is an earlier cleaning run, set A,
> whose row counts do not match the database). New output goes to
> `data/final_cleaned/` by default and does not overwrite `data/cleaned/`.

## Requirements

- Python 3.9+, with `pandas`, `numpy`, and `pyproj` (`pip install -r requirements.txt`
  at the repository root)
- Only `clean_properties.py` needs `pyproj`
- Tested under pandas 2.3.2 and 3.0.6; the two versions write byte-identical output
- Large files (properties 294 MB, violations 375 MB) are read in chunks (default
  200,000 rows) and only the needed columns are loaded; a full run takes about 25 seconds

## Usage

```bash
pip install -r requirements.txt
python data_processing/run_all.py                    # all four datasets, same behaviour as set B
python data_processing/run_all.py --only septa incidents
python data_processing/clean_violations.py --cutoff 2026-10-17T18:14:33
python data_processing/run_all.py --strict           # optional stricter mode (see below)
python data_processing/verify_against_B.py --reference "/path/to/5500 final/Cleaned"
```

Every script accepts `--input-dir` (default `<repo>/data/original`),
`--output-dir` (default `<repo>/data/final_cleaned`), and `--chunksize`.

## Files

| File | Role |
|---|---|
| `clean_properties.py` | OPA properties → `properties_import_processed_fixed.csv` |
| `clean_violations.py` | L&I violations → `violation_clean.csv` (`--cutoff`, `--strict`) |
| `clean_incidents.py` | Crime incidents → `incidents_cleaned.csv` (`--strict`) |
| `clean_septa.py` | SEPTA stops / stop_routes / transit_routes → `septa_cleaned/*.csv` |
| `run_all.py` | Runs the four scripts in order |
| `verify_against_B.py` | Compares the new output with set B and prints match rates |
| `_common.py` | Shared paths and command-line options |

## Inputs and outputs

| Dataset | Input (`data/original/`) | Output (`data/final_cleaned/`) | Output columns |
|---|---|---|---|
| properties | `opa_properties_public.csv` (78 columns, 583,716 rows) | `properties_import_processed_fixed.csv` | parcel_number, address_normalized, zip_code, census_tract, market_value, category_code_description, number_of_bedrooms, number_of_bathrooms, year_built, total_area, gis_point |
| violations | `violations.csv` (35 columns, 735,114 rows) | `violation_clean.csv` | violationnumber, address, violationdate, violationresolutiondate, violationstatus, opa_account_num, category |
| incidents | `incidents_part1_part2.csv` (19 columns, 120,950 rows) | `incidents_cleaned.csv` | incident_id, offense_category, incident_date, incident_time, dispatch_date_time, hour, geog |
| septa stops | `septa_stops.csv` (14,278 rows) | `septa_cleaned/septa_stops_without_srid.csv` | stop_id, stop_name, geog |
| septa stop_routes | `septa_stop_routes.csv` (20,400 rows) | `septa_cleaned/stop_routes.csv` | stop_id, route_id |
| septa transit_routes | derived from `septa_stop_routes.csv` | `septa_cleaned/transit_routes.csv` | route_id, short_name, long_name, route_type |

Set B's incidents file is named `incidents_cleaned (1).csv` (a browser download suffix);
this pipeline writes `incidents_cleaned.csv` (same rows), and `load_data.sql` reads that name.

The incidents file still carries `incident_date`, `incident_time` and `hour` so that it matches set B, but the
database does not store them (they are derived from `dispatch_date_time`; see `server/sql/schema.sql`).
`load_data.sql` reads the file into a temporary table, checks the three columns against the view
`incidents_local` and inserts only the stored columns.

## Cleaning steps

### properties

The rules below are May's, from `scripts/preprocess_properties.py` on `main`
(commits 0bbf3fd, 968483e, 822a84f). This script applies them, then writes the
11 columns of set B and zero-pads `parcel_number` to 9-digit text (the 18 Nov
fix; May's script did not pad).

1. **Column selection.** Only 11 source columns are read; the rest (owner, zoning,
   mailing_*, sale_*, `total_livable_area`, and so on) are not used by the database.
2. **parcel_number.** Strip, drop empty values, **zero-pad to 9-digit text**
   (`zfill(9)`), drop duplicates. 55,396 OPA numbers start with 0; treating them
   as numbers drops the leading zero and breaks the join to
   `violations.opa_account_num` (this happened in an earlier xlsx export and was
   fixed on 18 Nov).
3. **Text columns.** Strip, collapse whitespace, turn `''/NAN/NONE/NULL/N/A`
   into NULL; upper-case `category_code_description` (for example the double
   space in `APARTMENTS  > 4 UNITS` becomes a single space).
4. **address_normalized.** Upper-case `location`, strip `.` and `,`, and shorten
   `STREET→ST`, `AVENUE→AVE`, `BOULEVARD→BLVD`, `ROAD→RD`, `DRIVE→DR`, so
   addresses can be matched as text against violations.
5. **zip_code.** Keep the first 5 digits.
6. **Numeric ranges.** `market_value < 0` → NULL; `year_built` outside 1700–2026
   → NULL (985 zeros and 29 values after 2026); `number_of_bedrooms` and
   `number_of_bathrooms` outside 0–100 → NULL; `total_area <= 0` → NULL.
7. **`total_area` is land (lot) area, not livable area.** It is copied from the
   original `total_area` column; zeros become NULL (31,573 rows). Set B does not
   keep `total_livable_area`. Do not describe this column as living area in the
   app or the report.
8. **gis_point.** The original `shape` is `SRID=2272;POINT(x y)` (EPSG:2272,
   Pennsylvania State Plane South, US survey feet). pyproj converts it to WGS84
   (EPSG:4326) as `POINT(lon lat)` with 8 decimal places and no SRID. Points
   outside the Philadelphia box (lon −75.4 to −74.9, lat 39.8 to 40.2) or
   missing coordinates become NULL.
9. `market_value` is written as an integer (`717800`); the other numeric columns
   are written as float text (`3.0`, `1915.0`), matching set B.

### violations

1. **Column selection.** Keep 6 of the 35 source columns, plus `category` derived
   from `violationcode`. Coordinates, `violationcode`, `casetype`, and the rest
   are dropped.
2. **Dedup.** Drop duplicate `violationnumber` values, keeping the first row
   (the original file has 2 duplicates).
3. **Timestamps.** Parse `violationdate` and `violationresolutiondate` as UTC
   and write `YYYY-MM-DD HH:MM:SS+00:00` (no conversion to local time).
4. **opa_account_num.** Zero-pad to 9-digit text, to match `properties.parcel_number`.
5. **category** (inferred). Set B's category is a function of `violationcode`
   alone; this rule reproduces all 2,495 distinct codes: after stripping, a code
   of the form `<letters><optional digits>-...` maps `PM`→Property Maintenance,
   `F`/`FC`→Fire, `A`→Administrative, `B`→Building, `E`→Electrical, `P`→Plumbing,
   `R`→Residential; five codes are listed by hand: `9-3905` and `9-3902 (1)` →
   Administrative, `CP-312A`, `CP-305`, and `CP-101` → Property Maintenance;
   everything else (including a missing code) is Uncategorized. This mapping was
   inferred from the data, not taken from a teammate script.
6. **Things set B does not do, this script also does not do.** Rows with a
   missing `opa_account_num` or `address` are kept; OPA numbers are not checked
   against properties; resolution dates earlier than the violation date are left
   as they are.

### incidents

1. **incident_id.** Strip the trailing `.00000000` from `dc_key` to get 12-digit text.
2. **Missing coordinates.** Drop rows whose `lat` or `lng` is missing (211 ids).
3. **Duplicate ids.** After the coordinate filter, keep the first remaining row
   of each id (6 extra rows; the copy that still has coordinates is the one kept).
4. **Renames.** `text_general_code→offense_category`, `dispatch_date→incident_date`,
   `dispatch_time→incident_time`.
5. **incident_time.** Written as `H:MM:SS` with no leading zero on the hour (`4:07:00`).
6. **dispatch_date_time.** UTC, written `2026-02-28T09:07:00+00:00`.
7. **hour.** Recomputed from `dispatch_date_time` in America/New_York (the source
   `hour` column disagrees with local time on about 1,000 rows around daylight-saving
   changes; after the recompute it matches the hour of `incident_time`).
8. **geog.** Built from `lat`/`lng` as `POINT(lng lat)` (`%.10g`, WGS84, no SRID).
   All other source columns are dropped.

### septa

- **stops.** `geog = POINT(longitude latitude)` (the source text is copied as-is,
  with no SRID, hence the filename `without_srid`); 478 stops without coordinates
  have a NULL `geog`; leading/trailing blanks are stripped from `stop_name`
  (1 stop); `location_type`, `feed`, and `route_count` are dropped; rows are
  sorted by `stop_id` as text; no rows are removed.
- **stop_routes.** Keep only `stop_id` and `route_id`; no rows are removed.
- **transit_routes.** There is no separate route table in the source, so it is
  built by deduplicating `septa_stop_routes` on `route_id` (178 routes), renaming
  `route_short_name→short_name` and `route_long_name→long_name`, keeping
  `route_type`, and dropping `feed`.

## Optional flags (off by default; they differ from set B)

| Flag | Effect | Result |
|---|---|---|
| `clean_incidents.py --strict` | Also drop (0,0) coordinates (\|lat\|, \|lng\| < 1e-6) | 120,733 → 120,726 (set B keeps these 7 rows as `POINT(5.684341886e-14 5.684341886e-14)`) |
| `clean_violations.py --strict` | Set `violationresolutiondate` to NULL when it is earlier than the violation date (the row is kept) | 880 more nulls (set B keeps 873 such dates) |
| `clean_violations.py --cutoff TS` | Drop rows whose `violationdate` (UTC) is later than TS, to reproduce an older snapshot | `--cutoff 2026-10-17T18:14:33` yields 731,017 rows |

`run_all.py --strict` forwards `--strict` to violations and incidents;
`--cutoff` is forwarded only to violations.

## Verification against set B

`verify_against_B.py` was run under pandas 2.3.2 and 3.0.6 on the current
`data/original` files. Match rates are computed on keys that appear in both
files (NULL vs NULL counts as a match):

| Dataset | Rows (ours / set B) | Result |
|---|---|---|
| septa stop_routes | 20,400 / 20,400 | Byte-identical |
| septa transit_routes | 178 / 178 | Byte-identical |
| septa stops | 14,278 / 14,278 | Every column 100%; byte-identical except line endings (set B uses CRLF) |
| incidents | 120,733 / 120,733 | Same id set and order; every column 100% (including geog, hour, incident_time); byte-identical except line endings and a trailing newline |
| properties | 583,716 / 583,717 | On the 583,716 shared parcels: parcel_number and address_normalized 100%; zip_code, census_tract 99.9985%; market_value 99.9952%; category 99.9979%; bedrooms 99.989%; bathrooms 99.9858%; year_built 99.9974%; total_area 99.999%; gis_point 99.9961% within 1e-5 degrees (~1 m), only 0.0176% as an identical string |
| violations | 735,112 / 730,887 | On the 730,887 shared violation numbers: category and violationdate 100%; address 99.9906%; opa_account_num 99.9614%; violationstatus 99.511%; violationresolutiondate 99.5118%. `--cutoff 2026-10-17T18:14:33` yields 731,017 rows, 130 of which are not in set B |

## What cannot be reproduced

1. **The original violations file is newer than set B.** The original was
   downloaded on 29 Oct; set B comes from an earlier snapshot (latest violation
   2026-10-17 18:14:33 UTC). The original therefore has 4,225 extra rows (all
   new records from 31 Aug 2026 onward). On the shared rows, 3,574
   `violationstatus` values differ (3,129 COMPLIED→OPEN, 427 CLOSED→OPEN —
   cases closed after the snapshot), as do 3,568 `violationresolutiondate`
   values, 282 `opa_account_num` values, and 69 addresses. These are data
   updates, not a difference in cleaning rules. `--cutoff` removes rows after
   the snapshot, but status updates and 130 rows that predate the cutoff and
   are absent from set B remain.
2. **About 100 property values differ, and set B has one extra parcel.** Set B
   includes parcel `183172950` (1650 N 5TH CT, VACANT LAND, market_value 0),
   which is not in the original, plus about 100 differing values (market_value
   28, bedrooms 64, bathrooms 83, category 12, zip and census_tract 9 each,
   year_built 15). These look like a slightly different OPA download or a
   manual edit and cannot be produced from the original file.
3. **gis_point has a systematic offset of about 0.2 m.** A fresh EPSG:2272 →
   EPSG:4326 transform differs from set B by a median of about 0.2 m (99%
   under 0.25 m), so almost no WKT strings match exactly, but 99.996% agree
   within 1 m. The cause was not identified (pyproj/PROJ version or a
   different transform path are possible); EPSG:2272, ESRI:102729, 6565, and
   3652 all gave the same result.
4. **Row order.** Set B's properties and violations are not in the original
   file's order; this pipeline keeps the original order. The database is
   queried by key, so order does not matter.
5. **SEPTA did not match RDS (fixed Dec 7, 2026).** The set B SEPTA files are identical to the
   originals (14,278 stops, 20,400 pairs) and are reproduced exactly. They also agree with the SEPTA GTFS feed
   they came from (feed v202609271, `stop_times` joined to `trips` gives exactly the 20,400 pairs). The original
   RDS import lost rows, in two ways:
   - **40 stops:** the `stop_id` column was `varchar(50)`, 194 of the stop ids are 51–79 characters long (real GTFS
     ids, plus the `bus_` prefix), the import cut them to 50 characters, and 40 of the cut ids collided (the
     first stop per cut id was kept).
   - **1,202 pairs:** the import (Nov 11, 2026, about 15:59–16:00 ET) inserted `stop_routes` in transactions of
     100 rows, retried a failed batch row by row and skipped rows that still failed. It ran at the same time as
     the `septa_stops` import, so the first ~1,575 rows of the pair file referred to stops that had not been
     inserted yet and failed the foreign key. The pairs' stops and routes all exist now; only the pair rows
     were lost (14 bus routes, 1,092 stops). The transaction ids stored in the live rows and the table
     statistics (22,201 inserts for 19,198 live rows) point to this; the importer's error log no longer exists. The loader script itself was never in the repository.
   On Dec 7, 2026 the three SEPTA tables were reloaded one after the other from these files with the id columns
   changed to `text` (`server/sql/reload_septa.sql`): 14,278 stops, 178 routes, 20,400 pairs, 478 stops without
   coordinates.
   627 of the 14,278 stops have no route. That is how the GTFS feed is built, not a loss: they are 14 stations,
   46 entrances, 495 pathway nodes (elevators, stairs, faregates) and 72 boarding areas, which never appear in
   `stop_times`. All 13,495 platform stops and all 156 rail stops have at least one route.
6. **Missing teammate scripts for violations, incidents, and SEPTA.** May's
   property script is on GitHub (`scripts/preprocess_properties.py`). The set B
   scripts for the other three datasets were not in the repository, so the
   violation category mapping and the incident rules above were inferred from
   the data.
