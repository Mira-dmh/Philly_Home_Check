"""Clean Philadelphia incident records for PostgreSQL/PostGIS import.

Outputs are written to ``data/cleaned``:
  - clean_incidents.csv: valid, unique incident records with a WGS84 WKT point
  - incident_rejections.csv: rows excluded from the clean dataset with reasons
  - incident_cleaning_summary.csv: record counts for the preprocessing run
"""
import csv
import math
from collections import Counter
from datetime import date, time
from decimal import Decimal, InvalidOperation
from pathlib import Path


PROJECT_DIR = Path(__file__).resolve().parents[1]
SOURCE_PATH = PROJECT_DIR / "data" / "original" / "incidents_part1_part2.csv"
OUTPUT_DIR = PROJECT_DIR / "data" / "cleaned"
CLEAN_PATH = OUTPUT_DIR / "clean_incidents.csv"
REJECTIONS_PATH = OUTPUT_DIR / "incident_rejections.csv"
SUMMARY_PATH = OUTPUT_DIR / "incident_cleaning_summary.csv"
REQUIRED_COLUMNS = {
    "dc_key",
    "dispatch_date",
    "dispatch_time",
    "text_general_code",
    "lat",
    "lng",
}


def normalize_incident_id(value):
    """Remove the source's trailing decimal zeros without losing identifier text."""
    raw_value = (value or "").strip()
    if not raw_value:
        return ""
    try:
        number = Decimal(raw_value)
    except InvalidOperation:
        return raw_value
    return str(int(number)) if number == number.to_integral_value() else raw_value


def valid_coordinate(value, lower, upper):
    try:
        number = float((value or "").strip())
    except ValueError:
        return None
    if not math.isfinite(number) or not lower <= number <= upper:
        return None
    return number


def valid_date(value):
    try:
        return date.fromisoformat((value or "").strip()).isoformat()
    except ValueError:
        return None


def valid_time(value):
    try:
        return time.fromisoformat((value or "").strip()).isoformat()
    except ValueError:
        return None


def write_summary(stats):
    rows = [
        ("source_records", stats["source_records"]),
        ("clean_records", stats["clean_records"]),
        ("rejected_invalid_or_missing_incident_id", stats["invalid_incident_id"]),
        ("rejected_duplicate_incident_id", stats["duplicate_incident_id"]),
        ("rejected_invalid_dispatch_date", stats["invalid_dispatch_date"]),
        ("rejected_invalid_dispatch_time", stats["invalid_dispatch_time"]),
        ("rejected_invalid_or_missing_coordinates", stats["invalid_coordinates"]),
        ("missing_offense_category_replaced_with_unknown", stats["missing_offense_category"]),
    ]
    with SUMMARY_PATH.open("w", newline="", encoding="utf-8-sig") as summary_file:
        writer = csv.writer(summary_file)
        writer.writerow(["metric", "record_count"])
        writer.writerows(rows)


def main():
    if not SOURCE_PATH.is_file():
        raise FileNotFoundError(f"Source file not found: {SOURCE_PATH}")

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    stats = Counter()
    accepted_ids = set()
    with SOURCE_PATH.open(newline="", encoding="utf-8-sig") as source_file:
        reader = csv.DictReader(source_file)
        source_fields = list(reader.fieldnames or [])
        missing_columns = sorted(REQUIRED_COLUMNS - set(source_fields))
        if missing_columns:
            raise ValueError(f"Missing required columns: {', '.join(missing_columns)}")

        cleaned_fields = [
            "incident_id",
            *source_fields,
            "incident_date",
            "incident_time",
            "offense_category",
            "geom_wkt",
        ]
        rejection_fields = [*source_fields, "rejection_reason"]
        with CLEAN_PATH.open("w", newline="", encoding="utf-8-sig") as clean_file, \
             REJECTIONS_PATH.open("w", newline="", encoding="utf-8-sig") as rejection_file:
            clean_writer = csv.DictWriter(clean_file, fieldnames=cleaned_fields, extrasaction="ignore")
            rejection_writer = csv.DictWriter(
                rejection_file, fieldnames=rejection_fields, extrasaction="ignore"
            )
            clean_writer.writeheader()
            rejection_writer.writeheader()

            for row in reader:
                stats["source_records"] += 1
                incident_id = normalize_incident_id(row.get("dc_key"))
                incident_date = valid_date(row.get("dispatch_date"))
                incident_time = valid_time(row.get("dispatch_time"))
                latitude = valid_coordinate(row.get("lat"), -90, 90)
                longitude = valid_coordinate(row.get("lng"), -180, 180)

                reasons = []
                if not incident_id:
                    reasons.append("invalid_or_missing_incident_id")
                    stats["invalid_incident_id"] += 1
                elif incident_id in accepted_ids:
                    reasons.append("duplicate_incident_id")
                    stats["duplicate_incident_id"] += 1
                if incident_date is None:
                    reasons.append("invalid_dispatch_date")
                    stats["invalid_dispatch_date"] += 1
                if incident_time is None:
                    reasons.append("invalid_dispatch_time")
                    stats["invalid_dispatch_time"] += 1
                if latitude is None or longitude is None:
                    reasons.append("invalid_or_missing_coordinates")
                    stats["invalid_coordinates"] += 1

                if reasons:
                    row["rejection_reason"] = ";".join(reasons)
                    rejection_writer.writerow(row)
                    continue

                offense_category = (row.get("text_general_code") or "").strip()
                if not offense_category:
                    offense_category = "Unknown"
                    stats["missing_offense_category"] += 1
                output_row = dict(row)
                output_row.update(
                    {
                        "incident_id": incident_id,
                        "incident_date": incident_date,
                        "incident_time": incident_time,
                        "offense_category": offense_category,
                        "geom_wkt": f"POINT({longitude:.8f} {latitude:.8f})",
                    }
                )
                clean_writer.writerow(output_row)
                accepted_ids.add(incident_id)
                stats["clean_records"] += 1

    write_summary(stats)
    print(f"Source records: {stats['source_records']:,}")
    print(f"Clean records: {stats['clean_records']:,}")
    print(f"Rejected records: {stats['source_records'] - stats['clean_records']:,}")
    print(f"Clean data: {CLEAN_PATH}")
    print(f"Rejected data: {REJECTIONS_PATH}")
    print(f"Summary: {SUMMARY_PATH}")


if __name__ == "__main__":
    main()
