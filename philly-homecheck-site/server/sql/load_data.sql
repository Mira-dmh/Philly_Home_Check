-- Philly HomeCheck: load the cleaned CSV files into the tables created by schema.sql.
--
-- Run from the folder that contains the cleaned CSV files (the team kept them in "5500 final/Cleaned";
-- they are too large for GitHub and are git-ignored, so ask a teammate for them):
--   cd "<folder with the cleaned CSVs>"
--   psql "host=<RDS host> port=5432 dbname=philly_homecheck user=<user> sslmode=require" \
--        -f <repo>/philly-homecheck-site/server/sql/load_data.sql
--
-- IMPORTANT: parcel_number, opa_account_num and zip_code must be loaded as text (varchar columns). A spreadsheet
-- or pandas that reads them as numbers drops the leading zero (033185300 -> 33185300) and the property/violation join
-- then loses every parcel that starts with 0. The columns below are varchar, and \copy reads CSV fields as
-- text, so this works as long as the CSV itself still has the 9-digit values (use
-- properties_import_processed_fixed.csv, not the older properties_import_processed.xlsx).
--
-- The column lists below match the headers of those CSVs, and of the files that
-- data_processing/run_all.py writes to data/final_cleaned/.
-- Location columns hold WKT text such as POINT(-75.17042640 39.94282605); PostGIS casts it to geography.

\set ON_ERROR_STOP on

-- The properties file writes bedrooms and year built as decimals ("3.0", "1915.0"), which an integer column
-- rejects, so it is read into a temporary table first and cast on insert (the values are whole numbers).
CREATE TEMP TABLE stg_properties (
    parcel_number varchar(50), address_normalized text, zip_code varchar(10), census_tract varchar(20),
    market_value numeric(15,2), category_code_description text, number_of_bedrooms numeric, number_of_bathrooms numeric(4,1),
    year_built numeric, total_area numeric(15,2), gis_point geography(Point, 4326));
\copy stg_properties (parcel_number, address_normalized, zip_code, census_tract, market_value, category_code_description, number_of_bedrooms, number_of_bathrooms, year_built, total_area, gis_point) FROM 'properties_import_processed_fixed.csv' WITH (FORMAT csv, HEADER true)
INSERT INTO properties (parcel_number, address_normalized, zip_code, census_tract, market_value, category_code_description, number_of_bedrooms, number_of_bathrooms, year_built, total_area, gis_point)
SELECT parcel_number, address_normalized, zip_code, census_tract, market_value, category_code_description,
       number_of_bedrooms::integer, number_of_bathrooms, year_built::integer, total_area, gis_point
FROM stg_properties;

\copy violations (violationnumber, address, violationdate, violationresolutiondate, violationstatus, opa_account_num, category) FROM 'violation_clean.csv' WITH (FORMAT csv, HEADER true)

-- incidents_cleaned.csv is the file clean_incidents.py writes. (The copy the team downloaded earlier is named
-- "incidents_cleaned (1).csv", a browser suffix; the content is identical, so rename it to incidents_cleaned.csv.)
-- It carries incident_date, incident_time and hour as well, but the incidents table stores only
-- dispatch_date_time (third normal form; see schema.sql and the view incidents_local). So the file is read into
-- a temporary table, the three derived columns are checked against the view's expression, and only the stored
-- columns are inserted.
CREATE TEMP TABLE stg_incidents (
    incident_id varchar(50), offense_category text, incident_date date, incident_time time,
    dispatch_date_time timestamp, hour integer, geog geography(Point, 4326));
\copy stg_incidents (incident_id, offense_category, incident_date, incident_time, dispatch_date_time, hour, geog) FROM 'incidents_cleaned.csv' WITH (FORMAT csv, HEADER true)
INSERT INTO incidents (incident_id, dispatch_date_time, offense_category, geog)
SELECT incident_id, dispatch_date_time, offense_category, geog FROM stg_incidents;

-- Must return 0 mismatching rows in all three columns (the CSV values and the view agree).
SELECT COUNT(*) FILTER (WHERE s.incident_date IS DISTINCT FROM l.incident_date) AS date_mismatches,
       COUNT(*) FILTER (WHERE s.incident_time IS DISTINCT FROM l.incident_time) AS time_mismatches,
       COUNT(*) FILTER (WHERE s.hour          IS DISTINCT FROM l.hour)          AS hour_mismatches
FROM stg_incidents AS s JOIN incidents_local AS l USING (incident_id);

-- The cleaned SEPTA files have no repeated keys (14,278 distinct stop_ids, 20,400 distinct stop/route pairs, and
-- every pair refers to a stop and a route in the other two files), so they load directly. A duplicate or an
-- unknown stop would stop the script (ON_ERROR_STOP) instead of being skipped silently.
\copy septa_transit_routes (route_id, short_name, long_name, route_type) FROM 'septa_cleaned/transit_routes.csv' WITH (FORMAT csv, HEADER true)
\copy septa_stops (stop_id, stop_name, geog) FROM 'septa_cleaned/septa_stops_without_srid.csv' WITH (FORMAT csv, HEADER true)
\copy stop_routes (stop_id, route_id) FROM 'septa_cleaned/stop_routes.csv' WITH (FORMAT csv, HEADER true)

ANALYZE;

-- Row counts to expect after a fresh load with schema.sql: properties 583,717; violations 730,887;
-- incidents 120,733; septa_stops 14,278; septa_transit_routes 178; stop_routes 20,400.
-- The live RDS database was first loaded with varchar(50) stop IDs and had septa_stops 14,238 (194 IDs longer
-- than 50 characters were cut, which merged 40 stops) and stop_routes 19,198 (1,202 pairs were lost because the
-- first import loaded the pairs while the stops were still being loaded, so their foreign keys failed and the
-- importer skipped them). On Dec 7, 2026 the three SEPTA tables were reloaded in order (routes, stops, pairs) with
-- text ids by sql/reload_septa.sql, so the live counts now equal the ones above.
SELECT 'properties' AS tbl, COUNT(*) FROM properties
UNION ALL SELECT 'violations', COUNT(*) FROM violations
UNION ALL SELECT 'incidents', COUNT(*) FROM incidents
UNION ALL SELECT 'septa_stops', COUNT(*) FROM septa_stops
UNION ALL SELECT 'septa_transit_routes', COUNT(*) FROM septa_transit_routes
UNION ALL SELECT 'stop_routes', COUNT(*) FROM stop_routes;

-- Next: perf/optimize.sql, then perf/materialized_views.sql
--   node perf/run_sql.js perf/optimize.sql --confirm
--   node perf/run_sql.js perf/materialized_views.sql --confirm
