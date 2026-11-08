
from pathlib import Path
import numpy as np
import pandas as pd
from pyproj import Transformer

ROOT = Path(__file__).resolve().parent.parent

INPUT = ROOT / "data/original/opa_properties_public.csv"
OUTPUT = ROOT / "data/cleaned/properties_import.csv"

OUTPUT.parent.mkdir(parents=True, exist_ok=True)

REFERENCE_YEAR = 2026

KEEP = [
    "parcel_number",
    "location",
    "zip_code",
    "census_tract",
    "market_value",
    "category_code_description",
    "number_of_bedrooms",
    "number_of_bathrooms",
    "year_built",
    "total_area",
    "shape"
]

print("Loading property dataset...", flush=True)

df = pd.read_csv(
    INPUT,
    usecols=KEEP,
    dtype={
        "parcel_number": "string",
        "location": "string",
        "zip_code": "string",
        "census_tract": "string",
        "category_code_description": "string",
        "shape": "string"
    },
    low_memory=False
)

original_count = len(df)
print(f"Original rows: {original_count:,}", flush=True)

df["parcel_number"] = df["parcel_number"].str.strip()

df = df.dropna(subset=["parcel_number"])
df = df[df["parcel_number"] != ""]
df = df.drop_duplicates(subset=["parcel_number"]).copy()

text_cols = [
    "location",
    "zip_code",
    "census_tract",
    "category_code_description"
]

for col in text_cols:
    s = df[col].astype("string").str.strip()
    s = s.str.replace(r"\s+", " ", regex=True)
    df[col] = s.mask(
        s.str.upper().isin(["", "NAN", "NONE", "NULL", "N/A"])
    )

df["category_code_description"] = (
    df["category_code_description"].str.upper()
)

df["address_normalized"] = (
    df["location"]
    .str.upper()
    .str.replace(r"[.,]", " ", regex=True)
    .str.replace(r"\bSTREET\b", "ST", regex=True)
    .str.replace(r"\bAVENUE\b", "AVE", regex=True)
    .str.replace(r"\bBOULEVARD\b", "BLVD", regex=True)
    .str.replace(r"\bROAD\b", "RD", regex=True)
    .str.replace(r"\bDRIVE\b", "DR", regex=True)
    .str.replace(r"\s+", " ", regex=True)
    .str.strip()
)

df["zip_code"] = df["zip_code"].str.extract(
    r"(\d{5})",
    expand=False
)

numeric_cols = [
    "market_value",
    "number_of_bedrooms",
    "number_of_bathrooms",
    "year_built",
    "total_area"
]

for col in numeric_cols:
    df[col] = pd.to_numeric(df[col], errors="coerce")

df["market_value"] = df["market_value"].where(
    df["market_value"] >= 0
)

df["total_area"] = df["total_area"].where(
    df["total_area"] > 0
)

df["year_built"] = df["year_built"].where(
    df["year_built"].between(1700, REFERENCE_YEAR)
)

for col in ["number_of_bedrooms", "number_of_bathrooms"]:
    df[col] = df[col].where(
        df[col].between(0, 100)
    )

print("Converting coordinates...", flush=True)

xy = df["shape"].str.extract(
    r"^SRID=2272;POINT\s*\(\s*"
    r"([-+\d.eE]+)\s+([-+\d.eE]+)\s*\)$"
)

x = pd.to_numeric(
    xy[0], errors="coerce"
).to_numpy(dtype=float)

y = pd.to_numeric(
    xy[1], errors="coerce"
).to_numpy(dtype=float)

valid_xy = np.isfinite(x) & np.isfinite(y)

longitude = np.full(len(df), np.nan)
latitude = np.full(len(df), np.nan)

transformer = Transformer.from_crs(
    "EPSG:2272",
    "EPSG:4326",
    always_xy=True
)

longitude[valid_xy], latitude[valid_xy] = (
    transformer.transform(
        x[valid_xy],
        y[valid_xy]
    )
)

valid_geo = (
    np.isfinite(longitude)
    & np.isfinite(latitude)
    & (longitude >= -75.4)
    & (longitude <= -74.9)
    & (latitude >= 39.8)
    & (latitude <= 40.2)
)

df["longitude"] = np.where(
    valid_geo, longitude, np.nan
)

df["latitude"] = np.where(
    valid_geo, latitude, np.nan
)

df["gis_point"] = pd.Series(
    pd.NA,
    index=df.index,
    dtype="string"
)

df.loc[valid_geo, "gis_point"] = [
    f"POINT({lon:.8f} {lat:.8f})"
    for lon, lat in zip(
        longitude[valid_geo],
        latitude[valid_geo]
    )
]

final_columns = [
    "parcel_number",
    "location",
    "address_normalized",
    "zip_code",
    "census_tract",
    "market_value",
    "category_code_description",
    "number_of_bedrooms",
    "number_of_bathrooms",
    "year_built",
    "total_area",
    "longitude",
    "latitude",
    "gis_point"
]

df = df[final_columns].copy()

df.to_csv(OUTPUT, index=False)

print("\n===== CLEANING SUMMARY =====")
print(f"Original rows: {original_count:,}")
print(f"Cleaned rows: {len(df):,}")
print(f"Total columns: {len(df.columns)}")
print(f"Duplicates: {df['parcel_number'].duplicated().sum():,}")
print(f"Valid GIS points: {df['gis_point'].notna().sum():,}")

print("\nMissing values (%):")
print(
    (df.isna().mean() * 100)
    .round(2)
    .sort_values(ascending=False)
)

print("\nFinal columns:")
print(df.columns.tolist())

print(f"\nSaved to: {OUTPUT}", flush=True)
