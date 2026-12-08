# Data processing

Run the pipeline from the repository root with Python 3.9 or newer.

```sh
pip install -r requirements.txt
python3 data_processing/run_all.py
```

Inputs default to `data/original/` and outputs to `data/final_cleaned/`. Use
`--input-dir` and `--output-dir` to choose other directories. Properties,
violations, and incidents are read in chunks of 200,000 rows by default.
Use `--chunksize` to change the chunk size.

| Script | Raw input | Cleaned output |
| --- | --- | --- |
| `clean_properties.py` | `opa_properties_public.csv` | `properties_import_processed_fixed.csv` |
| `clean_violations.py` | `violations.csv` | `violation_clean.csv` |
| `clean_incidents.py` | `incidents_part1_part2.csv` | `incidents_cleaned.csv` |
| `clean_septa.py` | `septa_stops.csv`, `septa_stop_routes.csv` | `septa_cleaned/septa_stops_without_srid.csv`, `septa_cleaned/stop_routes.csv`, `septa_cleaned/transit_routes.csv` |

## Cleaning rules

- **Properties.** Drop empty parcel IDs, pad IDs to nine digits, and keep the first row for each parcel. Normalize addresses and ZIP codes. Blank out negative market values, nonpositive lot areas, years outside 1700–2026, and bedroom or bathroom counts outside 0–100. Convert Pennsylvania State Plane South points (EPSG:2272) to WGS84 and blank out points outside the Philadelphia bounds. The property cleaning rules build on the earlier `scripts/preprocess_properties.py`.
- **Violations.** Keep the first row for each violation number, format timestamps in UTC, and pad OPA account numbers to nine digits. Assign categories using code prefixes and a few exact-code exceptions. The category mapping was inferred from the cleaned data. Records with missing accounts or addresses are kept.
- **Incidents.** Drop rows without coordinates, then keep the first usable row for each incident ID. Format dispatch timestamps in UTC, compute the local hour in America/New_York, and write locations as WGS84 points. The CSV carries local date, time, and hour for the loader checks. The database derives those fields in the `incidents_local` view.
- **SEPTA.** Trim stop names and sort stops by ID. Format locations as WGS84 points when coordinates are available. Keep the source stop–route pairs and take the first record for each route ID to build the route table.

## Optional flags

- `run_all.py --only septa incidents` runs just the named datasets.
- `--strict` drops incident coordinates near (0, 0) and clears violation resolution dates that precede the violation date. Each cleaning script applies its own part of this option.
- `--cutoff 2026-10-17T18:14:33` drops violations after the given UTC timestamp. A newer source file can still contain updates to existing records.

The December 7 SEPTA reload corrected truncated stop IDs and missing stop–route pairs from the earlier database import. See `philly-homecheck-site/server/sql/reload_septa.sql` for the reload procedure.
