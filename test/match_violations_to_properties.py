"""Match Philadelphia violation records to OPA property records by parcel ID.

The exact join key is ``violations.opa_account_num`` =
``opa_properties_public.parcel_number``. The script uses only the Python
standard library and writes matched and unmatched records separately.
"""
import csv
from collections import Counter
from pathlib import Path


PROJECT_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = PROJECT_DIR / 'data' / 'original'
OUTPUT_DIR = PROJECT_DIR / 'data' / 'cleaned'
PROPERTY_FIELDS = [
    'parcel_number', 'location', 'owner_1', 'owner_2', 'zip_code', 'zoning',
    'category_code', 'category_code_description', 'building_code',
    'building_code_description', 'market_value', 'total_livable_area',
    'year_built', 'shape',
]
OUTPUT_PROPERTY_FIELDS = [f'property_{field}' for field in PROPERTY_FIELDS]


def require_columns(fieldnames, required, path):
    missing = sorted(required - set(fieldnames or []))
    if missing:
        raise ValueError(f"{path.name} is missing required column(s): {', '.join(missing)}")


def main():
    property_path = DATA_DIR / 'opa_properties_public.csv'
    violation_path = DATA_DIR / 'violations.csv'
    for path in (property_path, violation_path):
        if not path.is_file():
            raise FileNotFoundError(f'Data file not found: {path}')

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    properties = {}
    with property_path.open(newline='', encoding='utf-8-sig') as property_file:
        reader = csv.DictReader(property_file)
        require_columns(reader.fieldnames, {'parcel_number', *PROPERTY_FIELDS}, property_path)
        for row in reader:
            parcel = (row.get('parcel_number') or '').strip()
            if not parcel:
                continue
            if parcel in properties:
                raise ValueError(f'Duplicate parcel_number in property data: {parcel}')
            properties[parcel] = {field: row.get(field) or '' for field in PROPERTY_FIELDS}

    matched_path = OUTPUT_DIR / 'violations_matched_to_properties.csv'
    unmatched_path = OUTPUT_DIR / 'violations_unmatched_to_properties.csv'
    summary_path = OUTPUT_DIR / 'violation_property_match_summary.csv'
    stats = Counter()

    with violation_path.open(newline='', encoding='utf-8-sig') as violation_file:
        reader = csv.DictReader(violation_file)
        require_columns(reader.fieldnames, {'opa_account_num'}, violation_path)
        violation_fields = list(reader.fieldnames or [])
        with matched_path.open('w', newline='', encoding='utf-8-sig') as matched_file, \
             unmatched_path.open('w', newline='', encoding='utf-8-sig') as unmatched_file:
            matched_writer = csv.DictWriter(
                matched_file,
                fieldnames=[*violation_fields, *OUTPUT_PROPERTY_FIELDS],
                extrasaction='ignore',
            )
            unmatched_writer = csv.DictWriter(
                unmatched_file,
                fieldnames=[*violation_fields, 'match_status'],
                extrasaction='ignore',
            )
            matched_writer.writeheader()
            unmatched_writer.writeheader()
            for violation in reader:
                stats['input_violation_records'] += 1
                account = (violation.get('opa_account_num') or '').strip()
                property_row = properties.get(account) if account else None
                if property_row is None:
                    violation['match_status'] = (
                        'missing_opa_account_num' if not account else 'property_not_found'
                    )
                    unmatched_writer.writerow(violation)
                    stats[violation['match_status']] += 1
                    continue
                output_row = dict(violation)
                for field in PROPERTY_FIELDS:
                    output_row[f'property_{field}'] = property_row[field]
                matched_writer.writerow(output_row)
                stats['matched_exact_parcel_number'] += 1

    with summary_path.open('w', newline='', encoding='utf-8-sig') as summary_file:
        writer = csv.DictWriter(summary_file, fieldnames=['metric', 'record_count'])
        writer.writeheader()
        writer.writerow({'metric': 'property_records_indexed', 'record_count': len(properties)})
        for metric in (
            'input_violation_records', 'matched_exact_parcel_number',
            'property_not_found', 'missing_opa_account_num',
        ):
            writer.writerow({'metric': metric, 'record_count': stats[metric]})

    print(f'Properties indexed: {len(properties):,}')
    print(f'Violation records read: {stats["input_violation_records"]:,}')
    print(f'Exact parcel matches: {stats["matched_exact_parcel_number"]:,}')
    print(f'Unmatched: {stats["property_not_found"] + stats["missing_opa_account_num"]:,}')
    print(f'Matched records: {matched_path}')
    print(f'Unmatched records: {unmatched_path}')
    print(f'Match summary: {summary_path}')


if __name__ == '__main__':
    main()
