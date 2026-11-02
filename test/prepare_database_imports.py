#!/usr/bin/env python3
"""Create CSV files for database import.

Input:  data/original/*.csv
Output: data/cleaned/*_import.csv plus rejection and summary CSV files.

This script deliberately uses only the Python standard library, so it can run
with ``python3`` without installing pandas, pyproj, or PostGIS.
"""

from __future__ import annotations

import csv
import math
import re
from collections import Counter
from datetime import date, datetime, time
from pathlib import Path


PROJECT_DIR = Path(__file__).resolve().parents[1]
SOURCE_DIR = PROJECT_DIR / "data" / "original"
OUTPUT_DIR = PROJECT_DIR / "data" / "cleaned"

PROPERTY_COLUMNS = [
    "parcel_number", "location", "owner_1", "owner_2", "zip_code", "zoning",
    "market_value", "building_code", "building_code_description", "category_code",
    "category_code_description", "total_livable_area", "year_built", "latitude", "longitude",
]
VIOLATION_COLUMNS = [
    "violation_number", "case_number", "opa_account_num", "property_parcel_number",
    "violation_date", "violation_code", "violation_code_title", "violation_status",
    "case_status", "address", "zip_code", "council_district", "latitude", "longitude",
]
INCIDENT_COLUMNS = [
    "incident_id", "dc_dist", "psa", "dispatch_date_time", "incident_date", "incident_time",
    "hour", "location_block", "ucr_general", "offense_category", "latitude", "longitude",
]
STOP_COLUMNS = ["stop_id", "stop_name", "latitude", "longitude", "location_type", "feed", "route_count"]
ROUTE_COLUMNS = ["stop_id", "route_id", "route_short_name", "route_long_name", "route_type", "feed"]

POINT_2272 = re.compile(
    r"^\s*SRID=2272;POINT\s*\(\s*([-+0-9.eE]+)\s+([-+0-9.eE]+)\s*\)\s*$"
)


def text(value: object) -> str:
    return "" if value is None else str(value).strip()


def number(value: object, minimum: float | None = None, maximum: float | None = None) -> str:
    """Return a normalized finite number or an empty string."""
    raw = text(value).replace(",", "")
    if not raw:
        return ""
    try:
        parsed = float(raw)
    except ValueError:
        return ""
    if not math.isfinite(parsed) or (minimum is not None and parsed < minimum) or (maximum is not None and parsed > maximum):
        return ""
    return format(parsed, ".10g")


def integer(value: object, minimum: int | None = None, maximum: int | None = None) -> str:
    raw = text(value)
    if not raw:
        return ""
    try:
        parsed = int(float(raw))
    except ValueError:
        return ""
    if (minimum is not None and parsed < minimum) or (maximum is not None and parsed > maximum):
        return ""
    return str(parsed)


def clean_date(value: object) -> str:
    raw = text(value)
    if not raw:
        return ""
    try:
        return date.fromisoformat(raw[:10]).isoformat()
    except ValueError:
        return ""


def clean_time(value: object) -> str:
    raw = text(value)
    if not raw:
        return ""
    try:
        return time.fromisoformat(raw).replace(microsecond=0).isoformat()
    except ValueError:
        return ""


def clean_timestamp(value: object) -> str:
    raw = text(value)
    if not raw:
        return ""
    try:
        return datetime.fromisoformat(raw.replace("Z", "+00:00")).replace(microsecond=0).isoformat()
    except ValueError:
        return ""


def normalize_incident_id(value: object) -> str:
    raw = text(value)
    if not raw:
        return ""
    try:
        # dc_key is stored as a decimal in the source but represents an integer identifier.
        parsed = int(float(raw))
    except ValueError:
        return ""
    return str(parsed) if parsed > 0 else ""


def pa_south_to_wgs84(x_feet: float, y_feet: float) -> tuple[float, float]:
    """Convert EPSG:2272 (NAD83 / Pennsylvania South, US survey feet) to WGS84.

    The OPA source has coordinates in this state-plane projection.  This is an
    inverse Lambert Conformal Conic implementation, avoiding a pyproj runtime
    dependency for the final-project import script.
    """
    semi_major_axis = 6378137.0
    flattening = 1 / 298.257222101
    eccentricity = math.sqrt(2 * flattening - flattening * flattening)
    survey_foot_m = 1200 / 3937
    p1 = math.radians(39 + 56 / 60)
    p2 = math.radians(40 + 58 / 60)
    lat_origin = math.radians(39 + 20 / 60)
    lon_origin = math.radians(-(77 + 45 / 60))
    false_easting = 1_968_500 * survey_foot_m
    false_northing = 0.0

    def m(latitude: float) -> float:
        return math.cos(latitude) / math.sqrt(1 - eccentricity**2 * math.sin(latitude) ** 2)

    def t(latitude: float) -> float:
        return math.tan(math.pi / 4 - latitude / 2) / (
            (1 - eccentricity * math.sin(latitude)) / (1 + eccentricity * math.sin(latitude))
        ) ** (eccentricity / 2)

    cone = math.log(m(p1) / m(p2)) / math.log(t(p1) / t(p2))
    factor = m(p1) / (cone * t(p1) ** cone)
    rho_origin = semi_major_axis * factor * t(lat_origin) ** cone
    east = x_feet * survey_foot_m
    north = y_feet * survey_foot_m
    rho = math.hypot(east - false_easting, rho_origin - (north - false_northing))
    theta = math.atan2(east - false_easting, rho_origin - (north - false_northing))
    trial_t = (rho / (semi_major_axis * factor)) ** (1 / cone)
    latitude = math.pi / 2 - 2 * math.atan(trial_t)
    for _ in range(12):
        next_latitude = math.pi / 2 - 2 * math.atan(
            trial_t * ((1 - eccentricity * math.sin(latitude)) / (1 + eccentricity * math.sin(latitude))) ** (eccentricity / 2)
        )
        if abs(next_latitude - latitude) < 1e-13:
            latitude = next_latitude
            break
        latitude = next_latitude
    longitude = lon_origin + theta / cone
    return math.degrees(latitude), math.degrees(longitude)


def property_coordinates(shape: object) -> tuple[str, str]:
    match = POINT_2272.match(text(shape))
    if not match:
        return "", ""
    try:
        latitude, longitude = pa_south_to_wgs84(float(match.group(1)), float(match.group(2)))
    except (ValueError, OverflowError, ZeroDivisionError):
        return "", ""
    if not (24 <= latitude <= 50 and -90 <= longitude <= -60):
        return "", ""
    return f"{latitude:.7f}", f"{longitude:.7f}"


def open_csv(path: Path):
    return path.open("r", encoding="utf-8-sig", newline="")


def output_writer(path: Path, columns: list[str]):
    handle = path.open("w", encoding="utf-8", newline="")
    writer = csv.DictWriter(handle, fieldnames=columns, extrasaction="ignore")
    writer.writeheader()
    return handle, writer


def rejection_writer(name: str):
    return output_writer(OUTPUT_DIR / f"{name}_rejections.csv", ["source_row", "reason", "source_key"])


def clean_properties() -> tuple[set[str], dict[str, int]]:
    source = SOURCE_DIR / "opa_properties_public.csv"
    seen: set[str] = set()
    stats = Counter()
    out_handle, writer = output_writer(OUTPUT_DIR / "properties_import.csv", PROPERTY_COLUMNS)
    reject_handle, reject = rejection_writer("properties")
    try:
        with open_csv(source) as handle:
            for row_no, raw in enumerate(csv.DictReader(handle), start=2):
                stats["source_rows"] += 1
                parcel = text(raw.get("parcel_number"))
                location = text(raw.get("location"))
                if not parcel:
                    reject.writerow({"source_row": row_no, "reason": "missing parcel_number", "source_key": ""})
                    stats["rejected"] += 1
                    continue
                if parcel in seen:
                    reject.writerow({"source_row": row_no, "reason": "duplicate parcel_number", "source_key": parcel})
                    stats["rejected"] += 1
                    continue
                if not location:
                    reject.writerow({"source_row": row_no, "reason": "missing location", "source_key": parcel})
                    stats["rejected"] += 1
                    continue
                latitude, longitude = property_coordinates(raw.get("shape"))
                if not latitude:
                    stats["missing_or_invalid_coordinates"] += 1
                writer.writerow({
                    "parcel_number": parcel, "location": location,
                    "owner_1": text(raw.get("owner_1")), "owner_2": text(raw.get("owner_2")),
                    "zip_code": text(raw.get("zip_code")), "zoning": text(raw.get("zoning")),
                    "market_value": number(raw.get("market_value")),
                    "building_code": text(raw.get("building_code")),
                    "building_code_description": text(raw.get("building_code_description")),
                    "category_code": text(raw.get("category_code")),
                    "category_code_description": text(raw.get("category_code_description")),
                    "total_livable_area": number(raw.get("total_livable_area")),
                    "year_built": integer(raw.get("year_built"), 1600, 2100),
                    "latitude": latitude, "longitude": longitude,
                })
                seen.add(parcel)
                stats["clean_rows"] += 1
    finally:
        out_handle.close()
        reject_handle.close()
    return seen, dict(stats)


def clean_violations(property_parcels: set[str]) -> dict[str, int]:
    source = SOURCE_DIR / "violations.csv"
    seen: set[str] = set()
    stats = Counter()
    out_handle, writer = output_writer(OUTPUT_DIR / "violations_import.csv", VIOLATION_COLUMNS)
    reject_handle, reject = rejection_writer("violations")
    try:
        with open_csv(source) as handle:
            for row_no, raw in enumerate(csv.DictReader(handle), start=2):
                stats["source_rows"] += 1
                violation_number = text(raw.get("violationnumber"))
                if not violation_number:
                    reject.writerow({"source_row": row_no, "reason": "missing violation_number", "source_key": ""})
                    stats["rejected"] += 1
                    continue
                if violation_number in seen:
                    reject.writerow({"source_row": row_no, "reason": "duplicate violation_number", "source_key": violation_number})
                    stats["rejected"] += 1
                    continue
                opa = text(raw.get("opa_account_num"))
                matched_parcel = opa if opa in property_parcels else ""
                if opa and not matched_parcel:
                    stats["unmatched_opa_account"] += 1
                latitude = number(raw.get("lat"), -90, 90)
                longitude = number(raw.get("lng"), -180, 180)
                if bool(latitude) != bool(longitude):
                    latitude = longitude = ""
                if not latitude:
                    stats["missing_or_invalid_coordinates"] += 1
                writer.writerow({
                    "violation_number": violation_number,
                    "case_number": text(raw.get("casenumber")),
                    "opa_account_num": opa,
                    "property_parcel_number": matched_parcel,
                    "violation_date": clean_date(raw.get("violationdate")),
                    "violation_code": text(raw.get("violationcode")),
                    "violation_code_title": text(raw.get("violationcodetitle")),
                    "violation_status": text(raw.get("violationstatus")),
                    "case_status": text(raw.get("casestatus")),
                    "address": text(raw.get("address")), "zip_code": text(raw.get("zip")),
                    "council_district": text(raw.get("council_district")),
                    "latitude": latitude, "longitude": longitude,
                })
                seen.add(violation_number)
                stats["clean_rows"] += 1
    finally:
        out_handle.close()
        reject_handle.close()
    return dict(stats)


def clean_incidents() -> dict[str, int]:
    source = SOURCE_DIR / "incidents_part1_part2.csv"
    seen: set[str] = set()
    stats = Counter()
    out_handle, writer = output_writer(OUTPUT_DIR / "incidents_import.csv", INCIDENT_COLUMNS)
    reject_handle, reject = rejection_writer("incidents")
    try:
        with open_csv(source) as handle:
            for row_no, raw in enumerate(csv.DictReader(handle), start=2):
                stats["source_rows"] += 1
                incident_id = normalize_incident_id(raw.get("dc_key"))
                latitude = number(raw.get("lat"), -90, 90)
                longitude = number(raw.get("lng"), -180, 180)
                if not incident_id:
                    reason = "missing or invalid incident_id"
                elif incident_id in seen:
                    reason = "duplicate incident_id"
                elif not latitude or not longitude:
                    reason = "missing or invalid coordinates"
                else:
                    reason = ""
                if reason:
                    reject.writerow({"source_row": row_no, "reason": reason, "source_key": incident_id})
                    stats["rejected"] += 1
                    continue
                dispatch_time = clean_time(raw.get("dispatch_time"))
                hour = integer(raw.get("hour"), 0, 23)
                writer.writerow({
                    "incident_id": incident_id, "dc_dist": text(raw.get("dc_dist")), "psa": text(raw.get("psa")),
                    "dispatch_date_time": clean_timestamp(raw.get("dispatch_date_time")),
                    "incident_date": clean_date(raw.get("dispatch_date")), "incident_time": dispatch_time,
                    "hour": hour, "location_block": text(raw.get("location_block")),
                    "ucr_general": text(raw.get("ucr_general")), "offense_category": text(raw.get("text_general_code")),
                    "latitude": latitude, "longitude": longitude,
                })
                seen.add(incident_id)
                stats["clean_rows"] += 1
    finally:
        out_handle.close()
        reject_handle.close()
    return dict(stats)


def clean_stops() -> tuple[set[str], dict[str, int]]:
    source = SOURCE_DIR / "septa_stops.csv"
    seen: set[str] = set()
    stats = Counter()
    out_handle, writer = output_writer(OUTPUT_DIR / "septa_stops_import.csv", STOP_COLUMNS)
    reject_handle, reject = rejection_writer("septa_stops")
    try:
        with open_csv(source) as handle:
            for row_no, raw in enumerate(csv.DictReader(handle), start=2):
                stats["source_rows"] += 1
                stop_id, stop_name = text(raw.get("stop_id")), text(raw.get("stop_name"))
                latitude, longitude = number(raw.get("latitude"), -90, 90), number(raw.get("longitude"), -180, 180)
                if not stop_id:
                    reason = "missing stop_id"
                elif stop_id in seen:
                    reason = "duplicate stop_id"
                elif not stop_name:
                    reason = "missing stop_name"
                elif not latitude or not longitude:
                    reason = "missing or invalid coordinates"
                else:
                    reason = ""
                if reason:
                    reject.writerow({"source_row": row_no, "reason": reason, "source_key": stop_id})
                    stats["rejected"] += 1
                    continue
                writer.writerow({
                    "stop_id": stop_id, "stop_name": stop_name, "latitude": latitude, "longitude": longitude,
                    "location_type": integer(raw.get("location_type")), "feed": text(raw.get("feed")),
                    "route_count": integer(raw.get("route_count"), 0),
                })
                seen.add(stop_id)
                stats["clean_rows"] += 1
    finally:
        out_handle.close()
        reject_handle.close()
    return seen, dict(stats)


def clean_stop_routes(valid_stops: set[str]) -> dict[str, int]:
    source = SOURCE_DIR / "septa_stop_routes.csv"
    seen: set[tuple[str, str, str]] = set()
    stats = Counter()
    out_handle, writer = output_writer(OUTPUT_DIR / "septa_stop_routes_import.csv", ROUTE_COLUMNS)
    reject_handle, reject = rejection_writer("septa_stop_routes")
    try:
        with open_csv(source) as handle:
            for row_no, raw in enumerate(csv.DictReader(handle), start=2):
                stats["source_rows"] += 1
                stop_id, route_id, feed = text(raw.get("stop_id")), text(raw.get("route_id")), text(raw.get("feed"))
                composite_key = (stop_id, route_id, feed)
                if not stop_id or not route_id or not feed:
                    reason = "missing stop_id, route_id, or feed"
                elif stop_id not in valid_stops:
                    reason = "stop_id absent from cleaned septa_stops"
                elif composite_key in seen:
                    reason = "duplicate stop_id, route_id, feed"
                else:
                    reason = ""
                if reason:
                    reject.writerow({"source_row": row_no, "reason": reason, "source_key": "|".join(composite_key)})
                    stats["rejected"] += 1
                    continue
                writer.writerow({
                    "stop_id": stop_id, "route_id": route_id,
                    "route_short_name": text(raw.get("route_short_name")),
                    "route_long_name": text(raw.get("route_long_name")),
                    "route_type": integer(raw.get("route_type")), "feed": feed,
                })
                seen.add(composite_key)
                stats["clean_rows"] += 1
    finally:
        out_handle.close()
        reject_handle.close()
    return dict(stats)


def write_summary(stats_by_table: dict[str, dict[str, int]]) -> None:
    ordered_metrics = [
        "source_rows", "clean_rows", "rejected", "missing_or_invalid_coordinates", "unmatched_opa_account",
    ]
    with (OUTPUT_DIR / "database_import_cleaning_summary.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=["table", *ordered_metrics])
        writer.writeheader()
        for table, stats in stats_by_table.items():
            writer.writerow({"table": table, **{metric: stats.get(metric, 0) for metric in ordered_metrics}})


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    properties, property_stats = clean_properties()
    violation_stats = clean_violations(properties)
    incident_stats = clean_incidents()
    stops, stop_stats = clean_stops()
    route_stats = clean_stop_routes(stops)
    stats_by_table = {
        "properties": property_stats, "violations": violation_stats, "incidents": incident_stats,
        "septa_stops": stop_stats, "septa_stop_routes": route_stats,
    }
    write_summary(stats_by_table)
    print("Database import files created in:", OUTPUT_DIR)
    for table, stats in stats_by_table.items():
        print(f"{table}: {stats.get('clean_rows', 0):,} clean / {stats.get('source_rows', 0):,} source / {stats.get('rejected', 0):,} rejected")


if __name__ == "__main__":
    main()
