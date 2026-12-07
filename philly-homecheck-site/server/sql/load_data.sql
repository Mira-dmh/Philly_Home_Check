-- Philly HomeCheck: load the cleaned CSV files into the tables created by schema.sql.
--
-- Run from the folder that contains the cleaned CSV files (the team kept them in "5500 final/Cleaned";
-- they are too large for GitHub and are git-ignored, so ask a teammate for them):
--   cd "<folder with the cleaned CSVs>"
--   psql "host=<RDS host> port=5432 dbname=philly_homecheck user=<user> sslmode=require" \
--        -f <repo>/philly-homecheck-site/server/sql/load_data.sql
--
-- IMPORTANT: parcel_number, opa_account_num and zip_code must be loaded as TEXT. A spreadsheet or pandas
-- that reads them as numbers drops the leading zero (033185300 -> 33185300) and the property/violation join
-- then loses every parcel that starts with 0. The columns below are varchar, and \copy reads CSV fields as
-- text, so this works as long as the CSV itself still has the 9-digit values (use
-- properties_import_processed_fixed.csv, not the older properties_import_processed.xlsx).
--
-- The column lists below match the headers of those CSVs, and of the files that
-- data_processing/run_all.py writes to data/final_cleaned/.
-- Location columns hold WKT text such as POINT(-75.17042640 39.94282605); PostGIS casts it to geography.

\set ON_ERROR_STOP on

\copy properties (parcel_number, address_normalized, zip_code, census_tract, market_value, category_code_description, number_of_bedrooms, number_of_bathrooms, year_built, total_area, gis_point) FROM 'properties_import_processed_fixed.csv' WITH (FORMAT csv, HEADER true)

\copy violations (violationnumber, address, violationdate, violationresolutiondate, violationstatus, opa_account_num, category) FROM 'violation_clean.csv' WITH (FORMAT csv, HEADER true)

\copy incidents (incident_id, offense_category, incident_date, incident_time, dispatch_date_time, hour, geog) FROM 'incidents_cleaned (1).csv' WITH (FORMAT csv, HEADER true)

\copy septa_transit_routes (route_id, short_name, long_name, route_type) FROM 'septa_cleaned/transit_routes.csv' WITH (FORMAT csv, HEADER true)

-- The SEPTA files can contain repeated stop IDs and stop/route pairs (the same stop appears in more than one
-- feed or listing), so they go through staging tables and duplicates are skipped.
CREATE TEMP TABLE stg_stops (stop_id varchar, stop_name text, geog geography(Point, 4326));
\copy stg_stops (stop_id, stop_name, geog) FROM 'septa_cleaned/septa_stops_without_srid.csv' WITH (FORMAT csv, HEADER true)
INSERT INTO septa_stops SELECT DISTINCT ON (stop_id) stop_id, stop_name, geog FROM stg_stops ON CONFLICT DO NOTHING;

CREATE TEMP TABLE stg_stop_routes (stop_id varchar, route_id varchar);
\copy stg_stop_routes (stop_id, route_id) FROM 'septa_cleaned/stop_routes.csv' WITH (FORMAT csv, HEADER true)
INSERT INTO stop_routes
SELECT DISTINCT sr.stop_id, sr.route_id
FROM stg_stop_routes AS sr
JOIN septa_stops AS s ON s.stop_id = sr.stop_id
JOIN septa_transit_routes AS r ON r.route_id = sr.route_id
ON CONFLICT DO NOTHING;

ANALYZE;

-- Row counts to expect (Dec 5, 2026): properties 583,717; violations 730,887; incidents 120,733;
-- septa_stops 14,238; septa_transit_routes 178; stop_routes 19,198.
SELECT 'properties' AS tbl, COUNT(*) FROM properties
UNION ALL SELECT 'violations', COUNT(*) FROM violations
UNION ALL SELECT 'incidents', COUNT(*) FROM incidents
UNION ALL SELECT 'septa_stops', COUNT(*) FROM septa_stops
UNION ALL SELECT 'septa_transit_routes', COUNT(*) FROM septa_transit_routes
UNION ALL SELECT 'stop_routes', COUNT(*) FROM stop_routes;

-- Next: perf/optimize.sql, then perf/materialized_views.sql
--   node perf/run_sql.js perf/optimize.sql --confirm
--   node perf/run_sql.js perf/materialized_views.sql --confirm
