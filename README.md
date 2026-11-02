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

## Run

Python 3 is the only requirement. Clean incident data with:

```bash
python3 test/clean_incidents.py
```

Match violations to properties with:

```bash
python3 test/match_violations_to_properties.py
```

Generated CSV files are written to `data/cleaned/`. Both source and generated
