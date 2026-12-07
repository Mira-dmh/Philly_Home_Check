#!/usr/bin/env python3
"""Clean the L&I violations file  ->  violation_clean.csv  (set B).

Input : <input-dir>/violations.csv   (35 columns, ~735k rows, 375 MB)
Output: <output-dir>/violation_clean.csv
        columns: violationnumber, address, violationdate, violationresolutiondate,
                 violationstatus, opa_account_num, category

Steps (what set B does)
  1. read only the 7 needed columns, in chunks
  2. drop rows whose violationnumber was already seen (2 duplicate rows; first one wins)
  3. violationdate / violationresolutiondate: parsed as UTC and written as
     "YYYY-MM-DD HH:MM:SS+00:00" (no conversion to local time)
  4. opa_account_num: 9-digit zero-padded text
  5. category: derived from violationcode (see categorize()); the raw violationcode is NOT kept
  Everything else is kept as it is. Set B does NOT drop rows with a missing opa_account_num /
  address, does NOT check that the OPA account exists in properties, and does NOT repair
  resolution dates that are earlier than the violation date.

Options
  --cutoff TS   drop rows with violationdate (UTC) later than TS. The original file was
                downloaded on 29 Oct 2026, set B was built from an older snapshot whose last
                violation is 2026-10-17 18:14:33 UTC, so  --cutoff 2026-10-17T18:14:33
                reproduces set B's rows (status/resolution updates made after the older
                snapshot cannot be reproduced).
  --strict      (off by default, differs from set B) set violationresolutiondate to NULL when it
                is earlier than violationdate (873 rows in set B). The violation row is kept.
"""
import re

import pandas as pd

from _common import make_parser, require

USECOLS = ["violationnumber", "address", "violationdate", "violationresolutiondate",
           "violationstatus", "opa_account_num", "violationcode"]
OUT_COLS = ["violationnumber", "address", "violationdate", "violationresolutiondate",
            "violationstatus", "opa_account_num", "category"]

# --- category mapping -------------------------------------------------------------------
# INFERRED from the data (the original script is missing): B's category is a pure function
# of violationcode and this rule reproduces it for all 2,495 distinct codes.
#   code (stripped) = <letters><optional digits>-<rest>   with letters in PREFIX_CATEGORY
#   plus five hand-listed codes; anything else (incl. NULL code) = "Uncategorized".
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


def fmt(ts):
    return ts.dt.strftime("%Y-%m-%d %H:%M:%S+00:00")


def clean_chunk(df, seen, cutoff, strict):
    df = df[~df["violationnumber"].duplicated() & ~df["violationnumber"].isin(seen)].copy()
    seen.update(df["violationnumber"].dropna())
    vd = pd.to_datetime(df["violationdate"], utc=True, format="ISO8601", errors="coerce")
    rd = pd.to_datetime(df["violationresolutiondate"], utc=True, format="ISO8601", errors="coerce")
    if cutoff is not None:
        keep = ~(vd > cutoff)
        df, vd, rd = df[keep], vd[keep], rd[keep]
    if strict:
        rd = rd.mask(rd < vd)
    df["violationdate"] = fmt(vd)
    df["violationresolutiondate"] = fmt(rd)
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

    seen, n_in, n_out, first = set(), 0, 0, True
    for chunk in pd.read_csv(src, usecols=USECOLS, dtype=str, chunksize=args.chunksize):
        n_in += len(chunk)
        out = clean_chunk(chunk, seen, cutoff, args.strict)
        out.to_csv(dst, mode="w" if first else "a", header=first, index=False)
        first = False
        n_out += len(out)
        print(f"  violations: {n_in:,} rows read, {n_out:,} written", flush=True)
    print(f"violations: {n_in:,} -> {n_out:,} rows  ->  {dst}")


if __name__ == "__main__":
    main()
