"""Find crime records near one property and export CSV results.

No package installation is required; this script only uses Python's standard
library.
Run:
    python3 match_nearby_crimes.py
Optional:
    python3 match_nearby_crimes.py --parcel 776330000 --radius 500
"""
from pathlib import Path
import argparse
import csv
import math
import re
from collections import Counter

PROJECT_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = PROJECT_DIR / 'data'
OUTPUT_DIR = Path(__file__).resolve().parent


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--parcel', default='776330000', help='Property parcel number')
    parser.add_argument('--radius', type=float, default=500, help='Radius in meters')
    args = parser.parse_args()
    if not np.isfinite(args.radius) or args.radius <= 0:
        parser.error('--radius must be a finite positive number')

    property_path = DATA_DIR / 'opa_properties_public.csv'
    crime_path = DATA_DIR / 'incidents_part1_part2.csv'
    for path in (property_path, crime_path):
        if not path.is_file():
            raise FileNotFoundError(f'Data file not found: {path}')

    properties = pd.read_csv(
        property_path,
        usecols=['parcel_number', 'location', 'shape'],
        dtype='string'
    )
    properties['parcel_number'] = properties['parcel_number'].str.strip()
    selected = properties.loc[
        properties['parcel_number'] == args.parcel.strip()
    ].copy()
    if selected.empty:
        raise ValueError(f'Property not found: {args.parcel}')
    if len(selected) != 1:
        raise ValueError('Multiple property records found; resolve duplicate parcel IDs first.')

    # Convert the selected property's EPSG:2272 coordinates to longitude/latitude.
    coordinates = selected['shape'].str.extract(
        r'^\s*SRID=2272;POINT\s*\(\s*([-\d.eE+]+)\s+([-\d.eE+]+)\s*\)\s*$'
    )
    x = pd.to_numeric(coordinates[0], errors='coerce').iloc[0]
    y = pd.to_numeric(coordinates[1], errors='coerce').iloc[0]
    if not (pd.notna(x) and pd.notna(y) and np.isfinite(x) and np.isfinite(y)):
        raise ValueError('Selected property has no usable EPSG:2272 point coordinates.')
    transformer = Transformer.from_crs('EPSG:2272', 'EPSG:4326', always_xy=True)
    house_lng, house_lat = transformer.transform(float(x), float(y))
    if not (-180 <= house_lng <= 180 and -90 <= house_lat <= 90):
        raise ValueError('Property coordinate conversion produced invalid coordinates.')
    selected['lng'] = house_lng
    selected['lat'] = house_lat

    # Keep identifiers as text, including leading zeros and original source formatting.
    crimes = pd.read_csv(crime_path, dtype='string')
    crimes['lat'] = pd.to_numeric(crimes['lat'], errors='coerce')
    crimes['lng'] = pd.to_numeric(crimes['lng'], errors='coerce')
    valid = crimes['lat'].between(-90, 90) & crimes['lng'].between(-180, 180)
    excluded_count = int((~valid).sum())
    crimes = crimes.loc[valid].copy()

    # Haversine distance: approximate surface distance in meters, not walking distance.
    crime_lat = np.radians(crimes['lat'].to_numpy(dtype=float))
    crime_lng = np.radians(crimes['lng'].to_numpy(dtype=float))
    property_lat = np.radians(house_lat)
    property_lng = np.radians(house_lng)
    a = (
        np.sin((crime_lat - property_lat) / 2) ** 2
        + np.cos(property_lat) * np.cos(crime_lat)
        * np.sin((crime_lng - property_lng) / 2) ** 2
    )
    crimes['distance_m'] = 2 * 6_371_000 * np.arcsin(np.sqrt(np.clip(a, 0, 1)))
    nearby = crimes.loc[crimes['distance_m'] <= args.radius].copy()
    nearby = nearby.sort_values('distance_m')
    nearby.insert(0, 'matched_parcel_number', args.parcel.strip())
    nearby.insert(1, 'matched_property_address', selected['location'].iloc[0])

    # Counts are source records; duplicate incident identifiers need separate review.
    summary = (
        nearby.groupby('text_general_code', dropna=False)
        .size().reset_index(name='record_count')
        .sort_values('record_count', ascending=False)
    )
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    # Validated parcel IDs from this dataset are safe filename components.
    safe_parcel = ''.join(c for c in args.parcel.strip() if c.isalnum() or c in '-_')
    tag = f'{safe_parcel}_{args.radius:g}m'
    paths = {
        'Nearby crime records': OUTPUT_DIR / f'nearby_crimes_{tag}.csv',
        'Counts by offense category': OUTPUT_DIR / f'crime_summary_{tag}.csv',
        'Selected property': OUTPUT_DIR / f'selected_property_{safe_parcel}.csv',
    }
    nearby.to_csv(paths['Nearby crime records'], index=False, encoding='utf-8-sig')
    summary.to_csv(paths['Counts by offense category'], index=False, encoding='utf-8-sig')
    selected.to_csv(paths['Selected property'], index=False, encoding='utf-8-sig')

    print(f"Property: {selected['location'].iloc[0]} ({args.parcel})")
    print(f'Radius: {args.radius:g} meters')
    print(f'Matching source records: {len(nearby):,}')
    print(f'Records excluded for invalid/missing crime coordinates: {excluded_count:,}')
    print('All dates in the input file are included; no date filter is applied.')
    print('Locations may be approximate block locations, not exact crime addresses.')
    for label, path in paths.items():
        print(f'{label}: {path}')


def _pa_south_to_wgs84(x_feet, y_feet):
    """Convert EPSG:2272 (NAD83 / Pennsylvania South) to longitude/latitude.

    The source coordinates are in US survey feet.  NAD83 and WGS84 differ by
    far less than the accuracy needed for the requested radius match.
    """
    semi_major_axis = 6_378_137.0
    flattening = 1 / 298.257222101  # GRS80 ellipsoid
    eccentricity = math.sqrt(2 * flattening - flattening**2)
    us_survey_foot_m = 1200 / 3937
    parallel_1 = math.radians(39 + 56 / 60)
    parallel_2 = math.radians(40 + 58 / 60)
    latitude_origin = math.radians(39 + 20 / 60)
    longitude_origin = math.radians(-(77 + 45 / 60))
    false_easting = 1_968_500 * us_survey_foot_m

    def m(latitude):
        return math.cos(latitude) / math.sqrt(
            1 - eccentricity**2 * math.sin(latitude) ** 2
        )

    def t(latitude):
        sine = math.sin(latitude)
        return math.tan(math.pi / 4 - latitude / 2) / (
            (1 - eccentricity * sine) / (1 + eccentricity * sine)
        ) ** (eccentricity / 2)

    n = math.log(m(parallel_1) / m(parallel_2)) / math.log(
        t(parallel_1) / t(parallel_2)
    )
    projection_constant = m(parallel_1) / (n * t(parallel_1) ** n)
    rho_origin = semi_major_axis * projection_constant * t(latitude_origin) ** n
    easting = x_feet * us_survey_foot_m
    northing = y_feet * us_survey_foot_m
    rho = math.hypot(easting - false_easting, rho_origin - northing)
    theta = math.atan2(easting - false_easting, rho_origin - northing)
    t_value = (rho / (semi_major_axis * projection_constant)) ** (1 / n)
    latitude = math.pi / 2 - 2 * math.atan(t_value)
    for _ in range(12):
        sine = math.sin(latitude)
        next_latitude = math.pi / 2 - 2 * math.atan(
            t_value
            * ((1 - eccentricity * sine) / (1 + eccentricity * sine))
            ** (eccentricity / 2)
        )
        if abs(next_latitude - latitude) < 1e-13:
            latitude = next_latitude
            break
        latitude = next_latitude
    longitude = longitude_origin + theta / n
    return math.degrees(longitude), math.degrees(latitude)


def _as_finite_float(value):
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def _require_columns(fieldnames, required, path):
    missing = sorted(required - set(fieldnames or []))
    if missing:
        raise ValueError(f"{path.name} is missing required column(s): {', '.join(missing)}")


def _distance_m(latitude_a, longitude_a, latitude_b, longitude_b):
    latitude_difference = math.radians(latitude_b - latitude_a)
    longitude_difference = math.radians(longitude_b - longitude_a)
    a = (
        math.sin(latitude_difference / 2) ** 2
        + math.cos(math.radians(latitude_a))
        * math.cos(math.radians(latitude_b))
        * math.sin(longitude_difference / 2) ** 2
    )
    return 2 * 6_371_000 * math.asin(math.sqrt(min(1.0, max(0.0, a))))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--parcel', default='776330000', help='Property parcel number')
    parser.add_argument('--radius', type=float, default=500, help='Radius in meters')
    args = parser.parse_args()
    if not math.isfinite(args.radius) or args.radius <= 0:
        parser.error('--radius must be a finite positive number')

    property_path = DATA_DIR / 'opa_properties_public.csv'
    crime_path = DATA_DIR / 'incidents_part1_part2.csv'
    for path in (property_path, crime_path):
        if not path.is_file():
            raise FileNotFoundError(f'Data file not found: {path}')

    parcel = args.parcel.strip()
    with property_path.open(newline='', encoding='utf-8-sig') as property_file:
        reader = csv.DictReader(property_file)
        _require_columns(reader.fieldnames, {'parcel_number', 'location', 'shape'}, property_path)
        selected_rows = [
            row for row in reader if (row.get('parcel_number') or '').strip() == parcel
        ]
    if not selected_rows:
        raise ValueError(f'Property not found: {args.parcel}')
    if len(selected_rows) != 1:
        raise ValueError('Multiple property records found; resolve duplicate parcel IDs first.')
    selected = selected_rows[0]
    point = re.match(
        r'^\s*SRID=2272;POINT\s*\(\s*([-\d.eE+]+)\s+([-\d.eE+]+)\s*\)\s*$',
        selected.get('shape') or '',
    )
    if not point:
        raise ValueError('Selected property has no usable EPSG:2272 point coordinates.')
    x, y = _as_finite_float(point.group(1)), _as_finite_float(point.group(2))
    if x is None or y is None:
        raise ValueError('Selected property has no usable EPSG:2272 point coordinates.')
    house_lng, house_lat = _pa_south_to_wgs84(x, y)
    if not (-180 <= house_lng <= 180 and -90 <= house_lat <= 90):
        raise ValueError('Property coordinate conversion produced invalid coordinates.')
    selected['parcel_number'] = parcel
    selected['lng'] = f'{house_lng:.8f}'
    selected['lat'] = f'{house_lat:.8f}'

    nearby, counts, excluded_count = [], Counter(), 0
    with crime_path.open(newline='', encoding='utf-8-sig') as crime_file:
        reader = csv.DictReader(crime_file)
        _require_columns(reader.fieldnames, {'lat', 'lng', 'text_general_code'}, crime_path)
        crime_columns = list(reader.fieldnames or [])
        for row in reader:
            crime_lat, crime_lng = _as_finite_float(row.get('lat')), _as_finite_float(row.get('lng'))
            if (
                crime_lat is None or crime_lng is None
                or not -90 <= crime_lat <= 90 or not -180 <= crime_lng <= 180
            ):
                excluded_count += 1
                continue
            distance = _distance_m(house_lat, house_lng, crime_lat, crime_lng)
            if distance <= args.radius:
                output_row = dict(row)
                output_row['matched_parcel_number'] = parcel
                output_row['matched_property_address'] = selected.get('location') or ''
                output_row['distance_m'] = f'{distance:.3f}'
                nearby.append(output_row)
                counts[row.get('text_general_code') or ''] += 1

    nearby.sort(key=lambda row: float(row['distance_m']))
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    safe_parcel = ''.join(char for char in parcel if char.isalnum() or char in '-_')
    tag = f'{safe_parcel}_{args.radius:g}m'
    paths = {
        'Nearby crime records': OUTPUT_DIR / f'nearby_crimes_{tag}.csv',
        'Counts by offense category': OUTPUT_DIR / f'crime_summary_{tag}.csv',
        'Selected property': OUTPUT_DIR / f'selected_property_{safe_parcel}.csv',
    }
    with paths['Nearby crime records'].open('w', newline='', encoding='utf-8-sig') as output_file:
        writer = csv.DictWriter(
            output_file,
            fieldnames=['matched_parcel_number', 'matched_property_address', *crime_columns, 'distance_m'],
            extrasaction='ignore',
        )
        writer.writeheader()
        writer.writerows(nearby)
    with paths['Counts by offense category'].open('w', newline='', encoding='utf-8-sig') as output_file:
        writer = csv.DictWriter(output_file, fieldnames=['text_general_code', 'record_count'])
        writer.writeheader()
        for category, count in sorted(counts.items(), key=lambda item: (-item[1], item[0])):
            writer.writerow({'text_general_code': category, 'record_count': count})
    with paths['Selected property'].open('w', newline='', encoding='utf-8-sig') as output_file:
        writer = csv.DictWriter(output_file, fieldnames=list(selected))
        writer.writeheader()
        writer.writerow(selected)

    print(f"Property: {selected.get('location') or ''} ({args.parcel})")
    print(f'Radius: {args.radius:g} meters')
    print(f'Matching source records: {len(nearby):,}')
    print(f'Records excluded for invalid/missing crime coordinates: {excluded_count:,}')
    print('All dates in the input file are included; no date filter is applied.')
    print('Locations may be approximate block locations, not exact crime addresses.')
    for label, path in paths.items():
        print(f'{label}: {path}')


if __name__ == '__main__':
    main()
