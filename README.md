# Philly Home Check

This project finds Philadelphia crime records within a chosen straight-line
radius of an OPA property parcel.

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

The pipeline writes database-import CSVs, rejection logs, a run summary, and
property-level violation summaries to `data/cleaned/`. It keeps valid SEPTA
stops with missing coordinates for relational imports, while leaving their
coordinates blank so they are excluded from distance queries. Source and generated
CSV files remain local and are ignored by Git.
