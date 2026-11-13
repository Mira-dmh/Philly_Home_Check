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

Python 3 is the only requirement. Run the complete, reproducible cleaning
pipeline for property, violation, crime-incident, SEPTA-stop, and stop-route
data with:

```bash
python3 test/prepare_database_imports.py
```

The pipeline writes normalized database-import CSVs, rejection logs, a run
summary, and property-level violation summaries to `data/cleaned/`.  It keeps
valid SEPTA stops with missing coordinates for relational imports, while
leaving their coordinates blank so they are excluded from distance queries.
The original denormalized stop-route source becomes two files:
`septa_transit_routes_import.csv` and `stop_routes_import.csv`.

Source and generated CSV files remain local and are ignored by Git.

## Database setup

Set `DATABASE_URL` locally; never commit the RDS password.  After connecting
to the default `postgres` database, create the project database once:

```sql
CREATE DATABASE philly_homecheck;
```

Then run the schema, bulk import, and post-load indexes in order:

```bash
psql "$DATABASE_URL" -f SQL/01_schema.sql
(cd data/cleaned && psql "$DATABASE_URL" -f ../../SQL/02_load_data.sql)
psql "$DATABASE_URL" -f SQL/03_indexes.sql
```

The complete Milestone 3 query set, descriptions, access guidance, and the
reproducible runbook are in [`docs/milestone3_queries.md`](docs/milestone3_queries.md).

## Website

The web app (Express API + React client) lives in `philly-homecheck-site/`. See [philly-homecheck-site/README.md](philly-homecheck-site/README.md) for setup: you need Node.js 20.19+, a local `server/config.json` with the database password (not committed), and your IP allowed in the RDS security group.
