#!/usr/bin/env python3
"""Clean the police incident file  ->  incidents_cleaned.csv  (set B).

Input : <input-dir>/incidents_part1_part2.csv   (19 columns, ~121k rows)
Output: <output-dir>/incidents_cleaned.csv
        columns: incident_id, offense_category, incident_date, incident_time,
                 dispatch_date_time, hour, geog

Steps (what set B does)
  1. incident_id = dc_key without the trailing ".00000000" (12-digit text)
  2. rows without coordinates (lat or lng missing) are dropped
  3. repeated incident_id: the first remaining row wins (the coordinate filter runs first, so
     of a duplicate pair the row that has coordinates survives)
  4. renames: text_general_code -> offense_category, dispatch_date -> incident_date,
     dispatch_time -> incident_time
  5. incident_time is written as H:MM:SS (hour without a leading zero, e.g. 4:07:00)
  6. dispatch_date_time is UTC, written ISO style "2026-02-28T09:07:00+00:00"
  7. hour is RECOMPUTED as the hour of dispatch_date_time in America/New_York (local time);
     the source `hour` column is wrong for ~1,000 rows around daylight-saving changes
  8. geog = "POINT(lng lat)" from the lat/lng columns, numbers printed with 10 significant
     digits ("%.10g"), no SRID (WGS84). All other source columns are dropped.

Options
  --strict   (off by default, differs from set B) also drop rows whose coordinates are (0,0)
             (|lat|,|lng| < 1e-6). Set B keeps 7 such rows ("POINT(5.684341886e-14 5.684341886e-14)").
"""
import pandas as pd

from _common import make_parser, require

USECOLS = ["dc_key", "dispatch_date_time", "dispatch_date", "dispatch_time",
           "text_general_code", "lat", "lng"]
OUT_COLS = ["incident_id", "offense_category", "incident_date", "incident_time",
            "dispatch_date_time", "hour", "geog"]


def unpadded_time(s):
    parts = s.str.split(":", expand=True)
    return parts[0].astype("Int64").astype("string") + ":" + parts[1] + ":" + parts[2]


def clean_chunk(df, seen, strict):
    lat = pd.to_numeric(df["lat"], errors="coerce")
    lng = pd.to_numeric(df["lng"], errors="coerce")
    keep = lat.notna() & lng.notna()
    if strict:
        keep &= ~((lat.abs() < 1e-6) & (lng.abs() < 1e-6))
    df, lat, lng = df[keep].copy(), lat[keep], lng[keep]

    df["incident_id"] = df["dc_key"].str.strip().str.split(".").str[0]
    first_in_chunk = ~df["incident_id"].duplicated()
    fresh = ~df["incident_id"].isin(seen)
    ok = first_in_chunk & fresh
    df, lat, lng = df[ok].copy(), lat[ok], lng[ok]
    seen.update(df["incident_id"])

    ts = pd.to_datetime(df["dispatch_date_time"], utc=True, format="ISO8601")
    df["offense_category"] = df["text_general_code"]
    df["incident_date"] = df["dispatch_date"]
    df["incident_time"] = unpadded_time(df["dispatch_time"])
    df["dispatch_date_time"] = ts.dt.strftime("%Y-%m-%dT%H:%M:%S+00:00")
    df["hour"] = ts.dt.tz_convert("America/New_York").dt.hour
    df["geog"] = ["POINT(%.10g %.10g)" % (x, y) for x, y in zip(lng, lat)]
    return df[OUT_COLS]


def main():
    args = make_parser(__doc__, strict_help="also drop (0,0) coordinates").parse_args()
    src = require(args.input_dir / "incidents_part1_part2.csv")
    args.output_dir.mkdir(parents=True, exist_ok=True)
    dst = args.output_dir / "incidents_cleaned.csv"

    seen, n_in, n_out, first = set(), 0, 0, True
    for chunk in pd.read_csv(src, usecols=USECOLS, dtype=str, chunksize=args.chunksize):
        n_in += len(chunk)
        out = clean_chunk(chunk, seen, args.strict)
        out.to_csv(dst, mode="w" if first else "a", header=first, index=False)
        first = False
        n_out += len(out)
    print(f"incidents: {n_in:,} -> {n_out:,} rows  ->  {dst}")


if __name__ == "__main__":
    main()
