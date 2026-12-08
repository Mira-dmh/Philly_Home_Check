#!/usr/bin/env python3
"""Clean police incident records and format their locations."""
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
    ids = df["incident_id"]
    keep = ~ids.duplicated() & ~ids.isin(seen)
    df, lat, lng = df[keep].copy(), lat[keep], lng[keep]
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

    seen, n_in, n_out = set(), 0, 0
    for chunk_number, chunk in enumerate(pd.read_csv(src, usecols=USECOLS, dtype=str, chunksize=args.chunksize)):
        first = chunk_number == 0
        n_in += len(chunk)
        out = clean_chunk(chunk, seen, args.strict)
        out.to_csv(dst, mode="w" if first else "a", header=first, index=False)
        n_out += len(out)
    print(f"incidents: {n_in:,} -> {n_out:,} rows  ->  {dst}")


if __name__ == "__main__":
    main()
