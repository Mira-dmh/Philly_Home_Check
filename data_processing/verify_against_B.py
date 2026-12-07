#!/usr/bin/env python3
"""Compare the freshly cleaned files with the delivered final set (set B).

    python data_processing/verify_against_B.py --reference "/path/to/5500 final/Cleaned"

Per dataset it prints: row counts, column lists, number of keys only on one side, the match
rate of every column on the keys both files share (NULL == NULL counts as a match), whether
the key order is identical and whether the two files are byte-identical.
Geometry columns (gis_point) are compared exactly AND within --geom-tol degrees (default 1e-5,
about 1 m) because set B's coordinates differ from a fresh EPSG:2272 -> WGS84 transform by about 0.2 m.

--reference accepts set B's original file names (incidents_cleaned (1).csv) as well as
incidents_cleaned.csv.
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
import pandas as pd

from _common import DEFAULT_OUTPUT

DATASETS = [  # name, relative path, key columns, geometry columns
    ("properties", "properties_import_processed_fixed.csv", ["parcel_number"], ["gis_point"]),
    ("violations", "violation_clean.csv", ["violationnumber"], []),
    ("incidents", "incidents_cleaned.csv", ["incident_id"], ["geog"]),
    ("septa_stops", "septa_cleaned/septa_stops_without_srid.csv", ["stop_id"], ["geog"]),
    ("stop_routes", "septa_cleaned/stop_routes.csv", ["stop_id", "route_id"], []),
    ("transit_routes", "septa_cleaned/transit_routes.csv", ["route_id"], []),
]


def md5(path, normalize_eol=False):
    """MD5 of the file; with normalize_eol the \\r\\n line endings of set B (saved by Excel) are read as \\n and the final newline is ignored."""
    h = hashlib.md5()
    with open(path, "rb") as f:
        data = f.read()
    if normalize_eol:
        data = data.replace(b"\r\n", b"\n").rstrip(b"\n")
    return hashlib.md5(data).hexdigest()


def xy(s):
    e = s.str.extract(r"POINT\((\S+) (\S+)\)")
    return pd.to_numeric(e[0], errors="coerce"), pd.to_numeric(e[1], errors="coerce")


def find_ref(ref_dir, rel):
    p = ref_dir / rel
    if p.is_file():
        return p
    alt = p.with_name(p.stem + " (1)" + p.suffix)
    return alt if alt.is_file() else None


def compare(name, ours_p, ref_p, key, geom, tol):
    a = pd.read_csv(ours_p, dtype=str)
    b = pd.read_csv(ref_p, dtype=str)
    r = {"dataset": name, "rows_ours": len(a), "rows_ref": len(b),
         "columns_equal": list(a.columns) == list(b.columns),
         "byte_identical": md5(ours_p) == md5(ref_p),
         "identical_ignoring_line_endings": md5(ours_p, True) == md5(ref_p, True)}
    ka, kb = a[key].agg("|".join, axis=1) if len(key) > 1 else a[key[0]], \
             b[key].agg("|".join, axis=1) if len(key) > 1 else b[key[0]]
    a, b = a.assign(_k=ka).drop_duplicates("_k").set_index("_k"), b.assign(_k=kb).drop_duplicates("_k").set_index("_k")
    common = a.index.intersection(b.index)
    r["keys_only_ours"], r["keys_only_ref"], r["keys_common"] = len(a.index.difference(b.index)), len(b.index.difference(a.index)), len(common)
    cs = set(common)
    r["key_order_identical"] = [k for k in a.index if k in cs] == [k for k in b.index if k in cs]
    ca, cb = a.loc[common], b.loc[common]
    rates = {}
    for col in [c for c in b.columns if c in a.columns]:
        same = (ca[col] == cb[col]) | (ca[col].isna() & cb[col].isna())
        rates[col] = round(float(same.mean()) * 100, 4) if len(common) else None
        if col in geom:
            xa, ya = xy(ca[col].fillna("")); xb, yb = xy(cb[col].fillna(""))
            near = (((xa - xb).abs() < tol) & ((ya - yb).abs() < tol)) | (xa.isna() & xb.isna())
            rates[col + " (within tol)"] = round(float(near.mean()) * 100, 4)
    r["match_rate_pct"] = rates
    return r


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--reference", type=Path, required=True, help="folder with the delivered set B")
    p.add_argument("--ours", type=Path, default=DEFAULT_OUTPUT, help="folder with the new output")
    p.add_argument("--geom-tol", type=float, default=1e-5)
    p.add_argument("--json", type=Path, help="also write the results to this json file")
    args = p.parse_args()
    out = []
    for name, rel, key, geom in DATASETS:
        ours, ref = args.ours / rel, find_ref(args.reference, rel)
        if not ours.is_file() or ref is None:
            print(f"[skip] {name}: missing file ({ours if not ours.is_file() else rel} / reference)")
            continue
        res = compare(name, ours, ref, key, geom, args.geom_tol)
        out.append(res)
        print(f"\n== {name}: rows ours {res['rows_ours']:,} / B {res['rows_ref']:,}; columns equal: {res['columns_equal']}; "
              f"byte-identical: {res['byte_identical']} (ignoring CRLF / final newline: {res['identical_ignoring_line_endings']})")
        print(f"   keys common {res['keys_common']:,}, only ours {res['keys_only_ours']:,}, only B {res['keys_only_ref']:,}; "
              f"key order identical: {res['key_order_identical']}")
        for col, v in res["match_rate_pct"].items():
            print(f"   {col:<40s}{v}%")
    if args.json:
        args.json.write_text(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
