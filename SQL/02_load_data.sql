\set ON_ERROR_STOP on

-- Run this script from data/cleaned/, after running SQL/01_schema.sql:
--   cd data/cleaned
--   psql "$DATABASE_URL" -f ../../SQL/02_load_data.sql
-- Empty CSV fields are imported as SQL NULL.  Spatial values are built only
-- when both coordinates are present, so data-quality gaps stay explicit.

BEGIN;

\copy properties (parcel_number, location, address_normalized, owner_1, owner_2, zip_code, zoning, market_value, building_code, building_code_description, category_code, category_code_description, census_tract, number_of_bathrooms, number_of_bedrooms, total_livable_area, year_built, building_age, is_residential, latitude, longitude) FROM 'properties_import.csv' WITH (FORMAT csv, HEADER true, NULL '')

UPDATE properties
SET geom = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography
WHERE latitude IS NOT NULL AND longitude IS NOT NULL;

\copy violations (violation_number, case_number, opa_account_num, property_parcel_number, violation_date, case_create_date, violation_resolution_date, resolution_time_days, violation_code, violation_code_title, violation_category, violation_status, case_status, address, zip_code, council_district, latitude, longitude) FROM 'violations_import.csv' WITH (FORMAT csv, HEADER true, NULL '')

UPDATE violations
SET geom = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography
WHERE latitude IS NOT NULL AND longitude IS NOT NULL;

\copy incidents (incident_id, offense_category, incident_date, incident_time, dispatch_date_time, hour, latitude, longitude, geog) FROM 'incidents_import.csv' WITH (FORMAT csv, HEADER true, NULL '')

\copy septa_stops (stop_id, stop_name, latitude, longitude, location_type, feed, route_count) FROM 'septa_stops_import.csv' WITH (FORMAT csv, HEADER true, NULL '')

UPDATE septa_stops
SET geom = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography
WHERE latitude IS NOT NULL AND longitude IS NOT NULL;

\copy septa_transit_routes (route_id, feed, route_short_name, route_long_name, route_type) FROM 'septa_transit_routes_import.csv' WITH (FORMAT csv, HEADER true, NULL '')

\copy stop_routes (stop_id, route_id, feed) FROM 'stop_routes_import.csv' WITH (FORMAT csv, HEADER true, NULL '')

COMMIT;

ANALYZE;
