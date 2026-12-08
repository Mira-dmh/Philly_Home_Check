#!/usr/bin/env python3
"""Clean the OPA property CSV for PostgreSQL."""
import numpy as np
import pandas as pd

from _common import make_parser, require

KEEP = ["parcel_number", "location", "zip_code", "census_tract", "market_value",
        "category_code_description", "number_of_bedrooms", "number_of_bathrooms",
        "year_built", "total_area", "shape"]
OUT_COLS = ["parcel_number", "address_normalized", "zip_code", "census_tract", "market_value",
            "category_code_description", "number_of_bedrooms", "number_of_bathrooms",
            "year_built", "total_area", "gis_point"]
REFERENCE_YEAR = 2026
NULL_WORDS = ["", "NAN", "NONE", "NULL", "N/A"]
SHAPE_RE = r"^SRID=2272;POINT\s*\(\s*([-+\d.eE]+)\s+([-+\d.eE]+)\s*\)$"


def clean_text(s):
    s = s.astype("string").str.strip().str.replace(r"\s+", " ", regex=True)
    return s.mask(s.str.upper().isin(NULL_WORDS))


def to_wgs84(shape, transformer):
    """Return a gis_point WKT series. Out-of-box / unparsed points are NULL."""
    xy = shape.astype("string").str.extract(SHAPE_RE)
    x = pd.to_numeric(xy[0], errors="coerce").to_numpy(dtype=float)
    y = pd.to_numeric(xy[1], errors="coerce").to_numpy(dtype=float)
    ok = np.isfinite(x) & np.isfinite(y)
    lon = np.full(len(shape), np.nan)
    lat = np.full(len(shape), np.nan)
    if ok.any():
        lon[ok], lat[ok] = transformer.transform(x[ok], y[ok])
    valid = (np.isfinite(lon) & np.isfinite(lat) & (lon >= -75.4) & (lon <= -74.9)
             & (lat >= 39.8) & (lat <= 40.2))
    out = np.full(len(shape), None, dtype=object)
    out[valid] = [f"POINT({a:.8f} {b:.8f})" for a, b in zip(lon[valid], lat[valid])]
    return pd.Series(out, index=shape.index, dtype="object")


def clean_chunk(df, transformer, seen):
    df = df.copy()
    parcel_numbers = df["parcel_number"].astype("string").str.strip()
    df["parcel_number"] = parcel_numbers.str.zfill(9)
    df = df[parcel_numbers.notna() & parcel_numbers.ne("")].copy()
    df = df[~df["parcel_number"].duplicated() & ~df["parcel_number"].isin(seen)].copy()
    seen.update(df["parcel_number"])

    for col in ["location", "zip_code", "census_tract", "category_code_description"]:
        df[col] = clean_text(df[col])
    df["category_code_description"] = df["category_code_description"].str.upper()
    df["address_normalized"] = (
        df["location"].str.upper()
        .str.replace(r"[.,]", " ", regex=True)
        .str.replace(r"\bSTREET\b", "ST", regex=True)
        .str.replace(r"\bAVENUE\b", "AVE", regex=True)
        .str.replace(r"\bBOULEVARD\b", "BLVD", regex=True)
        .str.replace(r"\bROAD\b", "RD", regex=True)
        .str.replace(r"\bDRIVE\b", "DR", regex=True)
        .str.replace(r"\s+", " ", regex=True).str.strip()
    )
    df["zip_code"] = df["zip_code"].str.extract(r"(\d{5})", expand=False)

    mv = pd.to_numeric(df["market_value"], errors="coerce")
    mv = mv.where(mv >= 0)
    if mv.notna().all() and (mv == mv.round()).all():
        mv = mv.astype("Int64")
    df["market_value"] = mv
    for col in ["number_of_bedrooms", "number_of_bathrooms", "year_built", "total_area"]:
        df[col] = pd.to_numeric(df[col], errors="coerce").astype(float)
    df["total_area"] = df["total_area"].where(df["total_area"] > 0)
    df["year_built"] = df["year_built"].where(df["year_built"].between(1700, REFERENCE_YEAR))
    for col in ["number_of_bedrooms", "number_of_bathrooms"]:
        df[col] = df[col].where(df[col].between(0, 100))

    df["gis_point"] = to_wgs84(df["shape"], transformer)
    return df[OUT_COLS]


def main():
    args = make_parser(__doc__).parse_args()
    from pyproj import Transformer          # imported here so --help works without pyproj
    src = require(args.input_dir / "opa_properties_public.csv")
    args.output_dir.mkdir(parents=True, exist_ok=True)
    dst = args.output_dir / "properties_import_processed_fixed.csv"
    transformer = Transformer.from_crs("EPSG:2272", "EPSG:4326", always_xy=True)

    seen, n_in, n_out, n_gis = set(), 0, 0, 0
    nulls = None
    for chunk_number, chunk in enumerate(pd.read_csv(src, usecols=KEEP, dtype=str, chunksize=args.chunksize)):
        first = chunk_number == 0
        n_in += len(chunk)
        out = clean_chunk(chunk, transformer, seen)
        out.to_csv(dst, mode="w" if first else "a", header=first, index=False)
        n_out += len(out)
        n_gis += int(out["gis_point"].notna().sum())
        if nulls is None:
            nulls = out.isna().sum()
        else:
            nulls = nulls.add(out.isna().sum(), fill_value=0)
        print(f"  properties: {n_in:,} rows read, {n_out:,} written", flush=True)
    print(f"properties: {n_in:,} -> {n_out:,} rows  ->  {dst}")
    print("\n===== CLEANING SUMMARY =====")
    print(f"Original rows: {n_in:,}")
    print(f"Cleaned rows: {n_out:,}")
    print(f"Valid GIS points: {n_gis:,}")
    if nulls is not None and n_out:
        print("\nMissing values (%):")
        print((nulls / n_out * 100).round(2).sort_values(ascending=False).to_string())


if __name__ == "__main__":
    main()
