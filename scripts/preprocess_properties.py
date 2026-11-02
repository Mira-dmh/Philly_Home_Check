
from pathlib import Path
import numpy as np
import pandas as pd
from pyproj import Transformer

PROJECT_ROOT = Path(__file__).resolve().parent.parent
INPUT = PROJECT_ROOT / "data/raw/opa_properties_public.csv"
OUTPUT = PROJECT_ROOT / "data/processed/properties_cleaned.csv"
OUTPUT.parent.mkdir(parents=True, exist_ok=True)

REFERENCE_YEAR = 2026

KEEP = [
    "parcel_number", "pin", "location", "house_number",
    "street_direction", "street_name", "street_designation",
    "unit", "zip_code", "census_tract",
    "category_code_description", "year_built",
    "market_value", "total_area", "total_livable_area",
    "number_of_bedrooms", "number_of_bathrooms",
    "exterior_condition", "interior_condition",
    "zoning", "shape"
]

df = pd.read_csv(
    INPUT,
    usecols=KEEP,
    dtype={
        "parcel_number": "string",
        "pin": "string",
        "zip_code": "string",
        "census_tract": "string",
        "house_number": "string"
    },
    low_memory=False
)

print(f"Original rows: {len(df):,}", flush=True)

df["parcel_number"] = df["parcel_number"].str.strip()
df = df.dropna(subset=["parcel_number"])
df = df[df["parcel_number"] != ""]
df = df.drop_duplicates(subset="parcel_number").copy()

text_cols = [
    "pin", "location", "house_number", "street_direction",
    "street_name", "street_designation", "unit", "zip_code",
    "census_tract", "category_code_description",
    "exterior_condition", "interior_condition", "zoning"
]

for col in text_cols:
    s = df[col].astype("string").str.strip()
    s = s.str.replace(r"\s+", " ", regex=True)
    df[col] = s.mask(
        s.str.upper().isin(["", "NAN", "NONE", "NULL", "N/A"])
    )

for col in ["location", "category_code_description", "zoning"]:
    df[col] = df[col].str.upper()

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
    r"(\d{5})", expand=False
)

numeric_cols = [
    "year_built", "market_value", "total_area",
    "total_livable_area", "number_of_bedrooms",
    "number_of_bathrooms"
]

for col in numeric_cols:
    df[col] = pd.to_numeric(df[col], errors="coerce")

df["year_built"] = df["year_built"].where(
    df["year_built"].between(1700, REFERENCE_YEAR)
)

for col in ["market_value", "total_area", "total_livable_area"]:
    df[col] = df[col].where(df[col] > 0)

for col in ["number_of_bedrooms", "number_of_bathrooms"]:
    df[col] = df[col].where(df[col].between(0, 100))

df["property_age"] = REFERENCE_YEAR - df["year_built"]

residential_categories = {
    "SINGLE FAMILY",
    "MULTI FAMILY",
    "APARTMENTS > 4 UNITS",
    "MIXED USE"
}

df["is_residential_candidate"] = (
    df["category_code_description"]
    .str.replace(r"\s+", " ", regex=True)
    .isin(residential_categories)
)

print("Transforming geographic coordinates...", flush=True)

xy = df["shape"].astype("string").str.extract(
    r"^SRID=2272;POINT\s*\(\s*"
    r"([-+\d.eE]+)\s+([-+\d.eE]+)\s*\)$"
)

x = pd.to_numeric(xy[0], errors="coerce").to_numpy(dtype=float)
y = pd.to_numeric(xy[1], errors="coerce").to_numpy(dtype=float)

valid_xy = np.isfinite(x) & np.isfinite(y)

longitude = np.full(len(df), np.nan)
latitude = np.full(len(df), np.nan)

transformer = Transformer.from_crs(
    "EPSG:2272", "EPSG:4326", always_xy=True
)

longitude[valid_xy], latitude[valid_xy] = (
    transformer.transform(x[valid_xy], y[valid_xy])
)

valid_geo = (
    np.isfinite(longitude)
    & np.isfinite(latitude)
    & (longitude >= -75.4)
    & (longitude <= -74.9)
    & (latitude >= 39.8)
    & (latitude <= 40.2)
)

df["longitude"] = np.where(valid_geo, longitude, np.nan)
df["latitude"] = np.where(valid_geo, latitude, np.nan)
df["has_valid_coordinates"] = valid_geo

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

df.to_csv(OUTPUT, index=False)

print(f"Cleaned rows: {len(df):,}")
print(f"Total columns: {len(df.columns)}")
print(f"Duplicate parcels: {df['parcel_number'].duplicated().sum():,}")
print(f"Valid geographic points: {df['has_valid_coordinates'].sum():,}")
print(f"GIS points created: {df['gis_point'].notna().sum():,}")
print(
    f"Residential candidates: "
    f"{df['is_residential_candidate'].sum():,}"
)

print("\nMissing values (%):")
print((df.isna().mean() * 100).sort_values(ascending=False).head(12))

print("\nSample geographic data:")
print(
    df[
        ["parcel_number", "longitude", "latitude", "gis_point"]
    ]
    .dropna(subset=["gis_point"])
    .head(5)
    .to_string(index=False)
)

print(f"\nSaved cleaned dataset to: {OUTPUT}")
