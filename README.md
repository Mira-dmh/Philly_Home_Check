# Philly Home Check

This project helps users examine a Philadelphia property together with nearby
crime records, L&I violations, and SEPTA access.  It is a CIS 5500 database
project built on PostgreSQL and PostGIS.

## Data files

The raw CSV files are deliberately not included in this repository because
they are too large for GitHub. Download or otherwise obtain them, then place
them in `data/original/` using these exact filenames:

- `opa_properties_public.csv`
- `incidents_part1_part2.csv`
- `violations.csv`
- `septa_stops.csv`
- `septa_stop_routes.csv`

## Run

Install the Python packages, then run the cleaning pipeline for properties,
violations, incidents and SEPTA:

```bash
pip install -r requirements.txt
python3 data_processing/run_all.py
```

The pipeline writes cleaned CSVs to `data/final_cleaned/`
(`properties_import_processed_fixed.csv`, `violation_clean.csv`,
`incidents_cleaned.csv`, `septa_cleaned/*.csv`), with the same column names as
the files loaded into the database. To compare the output with the team's
delivered cleaned files, run:

```bash
python3 data_processing/verify_against_B.py --reference "/path/to/5500 final/Cleaned"
```

See `data_processing/README.md` for each cleaning step, the optional `--cutoff`
and `--strict` flags, and what cannot be reproduced from a newer original
snapshot. CSVs under `data/original/` and `data/cleaned/` are git-ignored.
Keep the pipeline output in `data/final_cleaned/` local as well; do not commit it.

## Dependencies

| Component | Requirement |
|-----------|-------------|
| Node.js | 20.19+ or 22.12+ (Vite 8 needs it; Render uses 22.12.0). `npm` comes with Node. |
| Server (`philly-homecheck-site/server`) | `cors`, `drizzle-orm`, `express`, `nodemon`, `pg`, `supertest`; dev: `jest` (see `package.json`, installed by `npm install`) |
| Clients (`client/`, `client-redesign/`) | `react`, `react-dom`, `react-router-dom`, `@mui/material`, `@mui/x-data-grid`, `@emotion/react`, `@emotion/styled`, `leaflet`, `react-leaflet`, `recharts`; dev: `vite`, `@vitejs/plugin-react` (see each `package.json`) |
| Python | Python 3.9+. The cleaning pipeline in `data_processing/` (`run_all.py` and the four `clean_*.py` scripts) needs `pandas`, `numpy` and `pyproj`: `pip install -r requirements.txt`. Use `verify_against_B.py` to compare the output with the delivered cleaned files. |
| Database | PostgreSQL 15+ with the PostGIS and `pg_trgm` extensions (we use PostgreSQL 18.3 + PostGIS 3.6.3 on AWS RDS). `psql` is needed to load the data. |

## Rebuild the database from scratch

The deployed database already exists. Follow these steps only to create a new copy (for example a local
PostgreSQL with PostGIS, or a new RDS instance). Nothing here runs automatically.

1. **Get the cleaned CSV files.** Either run the cleaning pipeline above on the raw files, or ask a teammate for
   the cleaned files used for the deployed database (`properties_import_processed_fixed.csv`,
   `violation_clean.csv`, `incidents_cleaned.csv`, `septa_cleaned/*.csv`; an earlier download of the incidents file is
   named `incidents_cleaned (1).csv`, rename it). `parcel_number`,
   `opa_account_num` and `zip_code` must stay text: a spreadsheet that turns `033185300` into `33185300`
   breaks the property/violation join.
2. **Create the tables:** `psql "host=<host> port=5432 dbname=philly_homecheck user=<user> sslmode=require" -f philly-homecheck-site/server/sql/schema.sql`
   (`incidents` stores only `dispatch_date_time`; the view `incidents_local` derives the local date, time and hour.
   SEPTA ids are `text`, so long stop ids are not cut.)
3. **Load the data:** run `philly-homecheck-site/server/sql/load_data.sql` with `psql` from the folder that holds the
   CSV files (it uses `\copy`; read the comments at the top of the file first). A fresh load gives 583,717
   properties, 730,887 violations, 120,733 incidents, 14,278 stops, 178 routes and 20,400 stop–route pairs. The
   deployed database was reloaded with these SEPTA counts on Dec 7, 2026 (`philly-homecheck-site/server/sql/reload_septa.sql`;
   the first import had cut long stop ids and lost 1,202 pairs).
4. **Add the indexes:** `node perf/run_sql.js perf/optimize.sql --confirm` (needs `server/config.json`, below)
5. **Create the materialized views used by Q7 and Q9:** `node perf/run_sql.js perf/materialized_views.sql --confirm`
   (run `perf/refresh_materialized_views.sql` after any later re-import).

### Create `server/config.json`

`philly-homecheck-site/server/config.json` holds the database credentials and is git-ignored. Copy the
template and put the real password in (get it from a teammate privately; never commit it or put it in a zip):

```bash
cd philly-homecheck-site/server
cp config.example.json config.json
# edit config.json: replace the rds_password placeholder (and rds_host / rds_user for a new database)
```

On a deployed server the same values come from the environment variables `RDS_HOST`, `RDS_PORT`, `RDS_USER`,
`RDS_PASSWORD`, `RDS_DB` instead. Then follow [philly-homecheck-site/README.md](philly-homecheck-site/README.md)
to start the API and the web app.

## Website

The web app (Express API + React client) lives in `philly-homecheck-site/`. See [philly-homecheck-site/README.md](philly-homecheck-site/README.md) for setup: you need Node.js 20.19+, a local `server/config.json` with the database password (not committed), and your IP allowed in the RDS security group.

Indexes, materialized views, and the timing scripts used to measure Q5–Q11 live in `perf/`. See [perf/README.md](perf/README.md).
