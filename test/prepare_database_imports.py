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
LEGACY_OUTPUTS = ("septa_stop_routes_import.csv",)

PROPERTY_COLUMNS = [
    "parcel_number", "location", "address_normalized", "owner_1", "owner_2", "zip_code", "zoning",
    "market_value", "building_code", "building_code_description", "category_code",
    "category_code_description", "census_tract", "number_of_bathrooms", "number_of_bedrooms",
    "total_livable_area", "year_built", "building_age", "is_residential", "latitude", "longitude",
]
VIOLATION_COLUMNS = [
    "violation_number", "case_number", "opa_account_num", "property_parcel_number",
    "violation_date", "case_create_date", "violation_resolution_date", "resolution_time_days",
    "violation_code", "violation_code_title", "violation_category", "violation_status",
    "case_status", "address", "zip_code", "council_district", "latitude", "longitude",
]
INCIDENT_COLUMNS = [
    "incident_id", "offense_category", "incident_date", "incident_time", "dispatch_date_time",
    "hour", "latitude", "longitude", "geog",
]
STOP_COLUMNS = ["stop_id", "stop_name", "latitude", "longitude", "location_type", "feed", "route_count"]
TRANSIT_ROUTE_COLUMNS = ["route_id", "feed", "route_short_name", "route_long_name", "route_type"]
STOP_ROUTE_COLUMNS = ["stop_id", "route_id", "feed"]

POINT_2272 = re.compile(
    r"^\s*SRID=2272;POINT\s*\(\s*([-+0-9.eE]+)\s+([-+0-9.eE]+)\s*\)\s*$"
)
OPEN_VIOLATION_AS_OF_DATE = date(2026, 11, 2)


def normalize_fixed_width_id(value: object, width: int = 9) -> str:
    """Normalize numeric identifiers without converting them to floating point."""
    raw = text(value)
    if not raw:
        return ""
    decimal_match = re.fullmatch(r"(\d+)\.0+", raw)
    digits = decimal_match.group(1) if decimal_match else raw
    if not digits.isdigit() or len(digits) > width:
        return ""
    return digits.zfill(width)


def normalized_address(value: object) -> str:
    """Produce a stable, searchable form without changing the source address."""
    return " ".join(text(value).upper().split())


def is_residential(category: object) -> str:
    return str(bool(re.search(
        r"SINGLE FAMILY|MULTI FAMILY|APARTMENT|RESIDENTIAL|CONDOMINIUM|CONDO|ROW|TWIN|DWELLING",
        text(category),
        re.IGNORECASE,
    ))).lower()


def classify_violation(violation_code: object, title: object) -> str:
    """Group detailed L&I codes into the ten app-facing violation categories."""
    code = text(violation_code).upper()
    value = f"{code} {text(title).upper()}"
    if code.startswith("A-") or re.search(r"\bADMINISTRATIVE\b", value):
        return "Administrative & Licensing"
    if code.startswith(("F-", "FC-")) or re.search(r"FIRE|SMOKE|ALARM|SPRINKLER|EXTINGUISHER", value):
        return "Fire Safety & Alarms"
    if re.search(r"TRASH|RUBBISH|REFUSE|LITTER|DEBRIS", value):
        return "Trash & Exterior Conditions"
    if re.search(r"SANITATION|PEST|RODENT|VERMIN|INSECT|INFEST", value):
        return "Sanitation & Pests"
    if re.search(r"ELECTRIC|WIRING|OUTLET|CIRCUIT|VOLTAGE", value):
        return "Electrical Safety"
    if re.search(r"PLUMB|WATER|SEWER|DRAIN|TOILET|SINK", value):
        return "Plumbing & Water"
    if re.search(r"STRUCTUR|ROOF|WALL|CEILING|FOUNDATION|STAIR|RAILING|HANDRAIL", value):
        return "Structural & Building"
    if re.search(r"ZONING|OCCUP|\bTCO\b|\bCO\b|NEW USE", value):
        return "Zoning & Occupancy"
    if re.search(r"WEED|OVERGROWTH|MAINTENANCE|EXTERIOR|GRAFFITI|STORAGE|PROPERTY LINE", value):
        return "Property Maintenance"
    return "Other"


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
    parsed = parse_date(value)
    return parsed.isoformat() if parsed else ""


def parse_date(value: object) -> date | None:
    raw = text(value)
    if not raw:
        return None
    try:
        return date.fromisoformat(raw[:10])
    except ValueError:
        return None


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
    # Keep IDs as text.  Parsing through float silently changes long IDs and
    # would collapse a non-zero decimal suffix that is part of an identifier.
    trailing_zero_decimal = re.fullmatch(r"(\d+)\.0+", raw)
    return trailing_zero_decimal.group(1) if trailing_zero_decimal else raw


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
                parcel = normalize_fixed_width_id(raw.get("parcel_number"))
                location = text(raw.get("location"))
                if not parcel:
                    reject.writerow({"source_row": row_no, "reason": "missing or invalid parcel_number", "source_key": ""})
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
                year_built = integer(raw.get("year_built"), 1600, 2100)
                writer.writerow({
                    "parcel_number": parcel, "location": location,
                    "address_normalized": normalized_address(location),
                    "owner_1": text(raw.get("owner_1")), "owner_2": text(raw.get("owner_2")),
                    "zip_code": text(raw.get("zip_code")), "zoning": text(raw.get("zoning")),
                    "market_value": number(raw.get("market_value")),
                    "building_code": text(raw.get("building_code")),
                    "building_code_description": text(raw.get("building_code_description")),
                    "category_code": text(raw.get("category_code")),
                    "category_code_description": text(raw.get("category_code_description")),
                    "census_tract": text(raw.get("census_tract")),
                    "number_of_bathrooms": integer(raw.get("number_of_bathrooms"), 0),
                    "number_of_bedrooms": integer(raw.get("number_of_bedrooms"), 0),
                    "total_livable_area": number(raw.get("total_livable_area")),
                    "year_built": year_built,
                    "building_age": str(2026 - int(year_built)) if year_built else "",
                    "is_residential": is_residential(raw.get("category_code_description")),
                    "latitude": latitude, "longitude": longitude,
                })
                seen.add(parcel)
                stats["clean_rows"] += 1
    finally:
        out_handle.close()
        reject_handle.close()
    return seen, dict(stats)


def write_violation_summaries(
    property_parcels: set[str],
    property_totals: dict[str, list[int]],
    category_totals: dict[tuple[str, str], list[int]],
) -> None:
    """Write property-level totals while retaining properties with no violations."""
    with (OUTPUT_DIR / "violation_property_summary.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=["parcel_number", "violation_count", "avg_resolution_time_days"])
        writer.writeheader()
        for parcel in sorted(property_parcels):
            count, total_days, dated_count = property_totals.get(parcel, [0, 0, 0])
            writer.writerow({
                "parcel_number": parcel,
                "violation_count": count,
                "avg_resolution_time_days": format(total_days / dated_count, ".2f") if dated_count else "",
            })
    with (OUTPUT_DIR / "violation_property_category_summary.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=[
            "parcel_number", "violation_category", "violation_count", "avg_resolution_time_days",
        ])
        writer.writeheader()
        for (parcel, category), (count, total_days, dated_count) in sorted(category_totals.items()):
            writer.writerow({
                "parcel_number": parcel,
                "violation_category": category,
                "violation_count": count,
                "avg_resolution_time_days": format(total_days / dated_count, ".2f") if dated_count else "",
            })


def clean_violations(property_parcels: set[str]) -> dict[str, int]:
    source = SOURCE_DIR / "violations.csv"
    seen: set[str] = set()
    stats = Counter()
    property_totals: dict[str, list[int]] = {}
    category_totals: dict[tuple[str, str], list[int]] = {}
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
                opa = normalize_fixed_width_id(raw.get("opa_account_num"))
                matched_parcel = opa if opa in property_parcels else ""
                if opa and not matched_parcel:
                    stats["unmatched_opa_account"] += 1
                latitude = number(raw.get("lat"), -90, 90)
                longitude = number(raw.get("lng"), -180, 180)
                if bool(latitude) != bool(longitude):
                    latitude = longitude = ""
                if not latitude:
                    stats["missing_or_invalid_coordinates"] += 1
                case_create_date = parse_date(raw.get("casecreateddate"))
                resolution_date = parse_date(raw.get("violationresolutiondate"))
                end_date = resolution_date or OPEN_VIOLATION_AS_OF_DATE
                resolution_days = ""
                if case_create_date and end_date >= case_create_date:
                    resolution_days = str((end_date - case_create_date).days)
                elif case_create_date:
                    stats["invalid_resolution_dates"] += 1
                category = classify_violation(raw.get("violationcode"), raw.get("violationcodetitle"))
                writer.writerow({
                    "violation_number": violation_number,
                    "case_number": text(raw.get("casenumber")),
                    "opa_account_num": opa,
                    "property_parcel_number": matched_parcel,
                    "violation_date": clean_date(raw.get("violationdate")),
                    "case_create_date": case_create_date.isoformat() if case_create_date else "",
                    "violation_resolution_date": resolution_date.isoformat() if resolution_date else "",
                    "resolution_time_days": resolution_days,
                    "violation_code": text(raw.get("violationcode")),
                    "violation_code_title": text(raw.get("violationcodetitle")),
                    "violation_category": category,
                    "violation_status": text(raw.get("violationstatus")),
                    "case_status": text(raw.get("casestatus")),
                    "address": text(raw.get("address")), "zip_code": text(raw.get("zip")),
                    "council_district": text(raw.get("council_district")),
                    "latitude": latitude, "longitude": longitude,
                })
                if matched_parcel:
                    property_values = property_totals.setdefault(matched_parcel, [0, 0, 0])
                    property_values[0] += 1
                    category_values = category_totals.setdefault((matched_parcel, category), [0, 0, 0])
                    category_values[0] += 1
                    if resolution_days:
                        property_values[1] += int(resolution_days)
                        property_values[2] += 1
                        category_values[1] += int(resolution_days)
                        category_values[2] += 1
                seen.add(violation_number)
                stats["clean_rows"] += 1
    finally:
        out_handle.close()
        reject_handle.close()
    write_violation_summaries(property_parcels, property_totals, category_totals)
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
                incident_date = clean_date(raw.get("dispatch_date"))
                incident_time = clean_time(raw.get("dispatch_time"))
                if not incident_id:
                    reason = "missing or invalid incident_id"
                    stats["invalid_or_missing_incident_id"] += 1
                elif incident_id in seen:
                    reason = "duplicate incident_id"
                    stats["duplicate_incident_id"] += 1
                elif not latitude or not longitude:
                    reason = "missing or invalid coordinates"
                    stats["missing_or_invalid_coordinates"] += 1
                elif not incident_date or not incident_time:
                    reason = "missing or invalid dispatch date or time"
                    stats["invalid_dispatch_datetime"] += 1
                else:
                    reason = ""
                if reason:
                    reject.writerow({"source_row": row_no, "reason": reason, "source_key": incident_id})
                    stats["rejected"] += 1
                    continue
                dispatch_date_time = clean_timestamp(raw.get("dispatch_date_time"))
                if not dispatch_date_time:
                    dispatch_date_time = f"{incident_date}T{incident_time}+00:00"
                hour = str(int(incident_time[:2]))
                offense_category = text(raw.get("text_general_code")) or "Unknown"
                if offense_category == "Unknown":
                    stats["missing_offense_category"] += 1
                writer.writerow({
                    "incident_id": incident_id, "offense_category": offense_category,
                    "incident_date": incident_date, "incident_time": incident_time,
                    "dispatch_date_time": dispatch_date_time, "hour": hour,
                    "latitude": latitude, "longitude": longitude,
                    "geog": f"POINT({longitude} {latitude})",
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
                else:
                    reason = ""
                if reason:
                    reject.writerow({"source_row": row_no, "reason": reason, "source_key": stop_id})
                    stats["rejected"] += 1
                    continue
                if bool(latitude) != bool(longitude):
                    latitude = longitude = ""
                if not latitude:
                    stats["missing_or_invalid_coordinates"] += 1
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
    seen_stop_routes: set[tuple[str, str, str]] = set()
    routes: dict[tuple[str, str], dict[str, str]] = {}
    stats = Counter()
    route_handle, route_writer = output_writer(
        OUTPUT_DIR / "septa_transit_routes_import.csv", TRANSIT_ROUTE_COLUMNS,
    )
    stop_route_handle, stop_route_writer = output_writer(
        OUTPUT_DIR / "stop_routes_import.csv", STOP_ROUTE_COLUMNS,
    )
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
                elif composite_key in seen_stop_routes:
                    reason = "duplicate stop_id, route_id, feed"
                else:
                    reason = ""
                if reason:
                    reject.writerow({"source_row": row_no, "reason": reason, "source_key": "|".join((stop_id, route_id, feed))})
                    stats["rejected"] += 1
                    continue
                route_key = (route_id, feed)
                route = {
                    "route_id": route_id, "feed": feed,
                    "route_short_name": text(raw.get("route_short_name")),
                    "route_long_name": text(raw.get("route_long_name")),
                    "route_type": integer(raw.get("route_type")),
                }
                previous_route = routes.get(route_key)
                if previous_route is None:
                    routes[route_key] = route
                    route_writer.writerow(route)
                elif previous_route != route:
                    # The source repeats route metadata for every stop.  Keep
                    # the first version but record any inconsistent duplicate.
                    stats["conflicting_route_metadata"] += 1
                stop_route_writer.writerow({"stop_id": stop_id, "route_id": route_id, "feed": feed})
                seen_stop_routes.add(composite_key)
                stats["clean_rows"] += 1
    finally:
        route_handle.close()
        stop_route_handle.close()
        reject_handle.close()
    return dict(stats)


def write_summary(stats_by_table: dict[str, dict[str, int]]) -> None:
    ordered_metrics = [
        "source_rows", "clean_rows", "rejected", "missing_or_invalid_coordinates", "unmatched_opa_account",
        "invalid_resolution_dates", "missing_offense_category", "invalid_or_missing_incident_id",
        "duplicate_incident_id", "invalid_dispatch_datetime", "conflicting_route_metadata",
    ]
    with (OUTPUT_DIR / "database_import_cleaning_summary.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=["table", *ordered_metrics])
        writer.writeheader()
        for table, stats in stats_by_table.items():
            writer.writerow({"table": table, **{metric: stats.get(metric, 0) for metric in ordered_metrics}})


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    # The source used to be exported as one denormalized stop-route CSV.  The
    # current schema imports two normalized files, so remove an old generated
    # artifact if it is present after upgrading the pipeline.
    for filename in LEGACY_OUTPUTS:
        (OUTPUT_DIR / filename).unlink(missing_ok=True)
    properties, property_stats = clean_properties()
    violation_stats = clean_violations(properties)
    incident_stats = clean_incidents()
    stops, stop_stats = clean_stops()
    route_stats = clean_stop_routes(stops)
    stats_by_table = {
        "properties": property_stats, "violations": violation_stats, "incidents": incident_stats,
        "septa_stops": stop_stats, "stop_routes": route_stats,
    }
    write_summary(stats_by_table)
    print("Database import files created in:", OUTPUT_DIR)
    for table, stats in stats_by_table.items():
        print(f"{table}: {stats.get('clean_rows', 0):,} clean / {stats.get('source_rows', 0):,} source / {stats.get('rejected', 0):,} rejected")


if __name__ == "__main__":
    main()
