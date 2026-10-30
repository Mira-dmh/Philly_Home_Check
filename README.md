# Philly Home Check

This project finds Philadelphia crime records within a chosen straight-line
radius of an OPA property parcel.

## Data files

The raw CSV files are deliberately not included in this repository because
they are too large for GitHub. Download or otherwise obtain them, then place
them in `data/` using these exact filenames:

- `opa_properties_public.csv`
- `incidents_part1_part2.csv`

## Run

Python 3 is the only requirement:

```bash
python3 test/match_nearby_crimes.py --parcel 776330000 --radius 500
```

The script writes three CSV files into `test/`:

- matching crime records, ordered by distance;
- counts grouped by offense category; and
- the selected property's details and converted coordinates.

Distances use the Haversine (straight-line surface) calculation, so they are
not walking or driving distances.
