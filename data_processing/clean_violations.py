#!/usr/bin/env python3
"""Clean L&I violation records and group codes by category."""
import re

import pandas as pd

from _common import make_parser, require

USECOLS = ["violationnumber", "address", "violationdate", "violationresolutiondate",
           "violationstatus", "opa_account_num", "violationcode"]
OUT_COLS = ["violationnumber", "address", "violationdate", "violationresolutiondate",
            "violationstatus", "opa_account_num", "category"]

PREFIX_RE = re.compile(r"^(PM|FC|F|A|B|E|P|R)\d*-")
PREFIX_CATEGORY = {"PM": "Property Maintenance", "FC": "Fire", "F": "Fire",
                   "A": "Administrative", "B": "Building", "E": "Electrical",
                   "P": "Plumbing", "R": "Residential"}
EXACT_CODE_CATEGORY = {"9-3905": "Administrative", "9-3902 (1)": "Administrative",
                       "CP-312A": "Property Maintenance", "CP-305": "Property Maintenance",
                       "CP-101": "Property Maintenance"}


def categorize(code):
    if pd.isna(code):
        return "Uncategorized"
    code = code.strip()
    if code in EXACT_CODE_CATEGORY:
        return EXACT_CODE_CATEGORY[code]
    m = PREFIX_RE.match(code)
    return PREFIX_CATEGORY[m.group(1)] if m else "Uncategorized"


def format_dates(ts):
    return ts.dt.strftime("%Y-%m-%d %H:%M:%S+00:00")


def clean_chunk(df, seen, cutoff, strict):
    df = df[~df["violationnumber"].duplicated() & ~df["violationnumber"].isin(seen)].copy()
    seen.update(df["violationnumber"].dropna())
    violation_dates = pd.to_datetime(df["violationdate"], utc=True, format="ISO8601", errors="coerce")
    resolution_dates = pd.to_datetime(df["violationresolutiondate"], utc=True, format="ISO8601", errors="coerce")
    if cutoff is not None:
        keep = ~(violation_dates > cutoff)
        df, violation_dates, resolution_dates = df[keep], violation_dates[keep], resolution_dates[keep]
    if strict:
        resolution_dates = resolution_dates.mask(resolution_dates < violation_dates)
    df["violationdate"] = format_dates(violation_dates)
    df["violationresolutiondate"] = format_dates(resolution_dates)
    df["opa_account_num"] = df["opa_account_num"].str.strip().str.zfill(9)
    df["category"] = df["violationcode"].map(categorize)
    return df[OUT_COLS]


def main():
    args = make_parser(__doc__, strict_help="null resolution dates earlier than violation dates",
                       cutoff=True).parse_args()
    src = require(args.input_dir / "violations.csv")
    args.output_dir.mkdir(parents=True, exist_ok=True)
    dst = args.output_dir / "violation_clean.csv"
    cutoff = pd.Timestamp(args.cutoff, tz="UTC") if args.cutoff else None

    seen, n_in, n_out = set(), 0, 0
    for chunk_number, chunk in enumerate(pd.read_csv(src, usecols=USECOLS, dtype=str, chunksize=args.chunksize)):
        first = chunk_number == 0
        n_in += len(chunk)
        out = clean_chunk(chunk, seen, cutoff, args.strict)
        out.to_csv(dst, mode="w" if first else "a", header=first, index=False)
        n_out += len(out)
        print(f"  violations: {n_in:,} rows read, {n_out:,} written", flush=True)
    print(f"violations: {n_in:,} -> {n_out:,} rows  ->  {dst}")


if __name__ == "__main__":
    main()
