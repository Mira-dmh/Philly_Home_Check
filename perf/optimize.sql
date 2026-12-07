-- =====================================================================================
-- Philly HomeCheck — proposed optimizations (indexes + statistics)
--
-- DOES NOT RUN AUTOMATICALLY. Apply only after the team approves and after
--   1) perf/list_indexes.sql has been checked (skip any index that already exists under another name),
--   2) the "before" timings have been saved (node perf/time_queries.js --label before).
--
-- Apply with ONE of:
--   psql "host=<RDS host> port=5432 dbname=philly_homecheck user=<user> sslmode=require" -f perf/optimize.sql
--   node perf/run_sql.js perf/optimize.sql --confirm
-- Undo with perf/rollback.sql. Every index created here is named perf_* so the rollback is exact.
--
-- Notes
--   * CREATE INDEX blocks writes to the table while it builds (seconds to ~1 min here). The app is
--     read-only, so the live site keeps working; reads are not blocked.
--   * Indexes take disk space on the RDS instance (estimate: tens of MB in total).
--   * The SQL of the app is NOT changed; the planner picks the indexes up by itself.
-- =====================================================================================

-- ---------- Spatial (PostGIS GiST) --------------------------------------------------
-- Q6 nearby_incidents, Q11 compare_properties: ST_DWithin(property point, incidents.geog, radius).
-- README notes incidents has no spatial index, so every call scans all ~120k incidents.
CREATE INDEX IF NOT EXISTS perf_incidents_geog_gist
    ON incidents USING GIST (geog);

-- Q7, Q9, Q11, /nearby_stops: ST_DWithin(property point, septa_stops.geog, 500/750) and the KNN
-- "ORDER BY geog <-> point" in Q11. A GiST index on septa_stops.geog probably exists already
-- (Q11's comment mentions it). If list_indexes.sql shows one, DELETE this statement.
-- [Nov 17 list_indexes result] septa_stops already has a GiST index on geog -> skipped:
-- CREATE INDEX IF NOT EXISTS perf_septa_stops_geog_gist
--     ON septa_stops USING GIST (geog);

-- Optional: properties are always the "outer" side of our spatial joins (we start from one parcel or
-- from all high-violation parcels), so an index on properties.gis_point helps none of Q5–Q11.
-- Kept here, commented, in case a future query searches properties by location.
-- The cast makes it usable whether gis_point is geometry or geography.
-- CREATE INDEX IF NOT EXISTS perf_properties_gis_point_gist
--     ON properties USING GIST ((gis_point::geography));

-- ---------- B-tree ------------------------------------------------------------------
-- Q4 incident_categories: the date range (start_date, optional end_date, New York calendar days) is converted to
-- UTC bounds and applied directly to the timestamp, WHERE dispatch_date_time >= <start> AND dispatch_date_time < <end>
-- (routes.js). A plain B-tree on that column serves such a range condition, so a narrow range (a day or a month)
-- reads only its own rows instead of all ~120k. The default call (start_date=2026-01-01, no end_date) matches
-- almost every row, so it still scans the table; the index does not slow it down. The column is a UTC
-- wall clock in a timestamp column, which is why no time zone is involved in the index.
CREATE INDEX IF NOT EXISTS perf_incidents_dispatch
    ON incidents (dispatch_date_time);

-- Q3, Q5 (property part), Q7, Q9, Q10, Q11: violations joined / filtered by opa_account_num;
-- Q10 and Q11 also filter violationstatus = 'OPEN'. One composite index serves both.
CREATE INDEX IF NOT EXISTS perf_violations_opa_status
    ON violations (opa_account_num, violationstatus);

-- Q1, Q6, Q11, /nearby_stops look up properties by parcel_number. If parcel_number is already the
-- primary key (list_indexes.sql shows properties_pkey or similar), DELETE this statement.
-- [Nov 17] parcel_number is the primary key (properties_pkey) -> skipped:
-- CREATE INDEX IF NOT EXISTS perf_properties_parcel_number
--     ON properties (parcel_number);

-- Q10 open_violations: WHERE UPPER(TRIM(address_normalized)) = UPPER(TRIM($1)).
-- An expression index on exactly that expression turns a 580k-row scan into an index lookup.
CREATE INDEX IF NOT EXISTS perf_properties_address_upper
    ON properties ((UPPER(TRIM(address_normalized))));

-- Q8, Q9, Q11 (EXISTS on stop_routes), /search_stops, /nearby_stops: joins on stop_routes.
-- Skip either one if the primary key of stop_routes already starts with that column.
-- [Nov 17] stop_routes_pkey (stop_id, route_id) + an index on route_id already exist -> skipped:
-- CREATE INDEX IF NOT EXISTS perf_stop_routes_stop_id
--     ON stop_routes (stop_id);
-- CREATE INDEX IF NOT EXISTS perf_stop_routes_route_id
--     ON stop_routes (route_id);

-- Q5 resolution_time and Q11 city_resolution: the citywide average reads every resolved violation.
-- A partial covering index lets Postgres read only the needed columns (index-only scan) instead of
-- the whole violations table. Benefit depends on the visibility map (autovacuum); measure it.
CREATE INDEX IF NOT EXISTS perf_violations_resolved_cover
    ON violations (category)
    INCLUDE (opa_account_num, violationdate, violationresolutiondate)
    WHERE violationresolutiondate IS NOT NULL AND violationdate IS NOT NULL;

-- Q2 properties (not in the timing set, cheap to add): WHERE zip_code = $1 AND market_value BETWEEN ...
CREATE INDEX IF NOT EXISTS perf_properties_zip_value
    ON properties (zip_code, market_value DESC);

-- /search_properties (A1 address autocomplete, ILIKE '%text%'): trigram GIN index. Needs the pg_trgm
-- extension (allowed on RDS for rds_superuser members). [Dec 2] enabled.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS perf_properties_address_trgm
    ON properties USING GIN (address_normalized gin_trgm_ops);

-- ---------- Statistics --------------------------------------------------------------
-- Fresh statistics so the planner knows about the new indexes and the real row counts.
ANALYZE properties;
ANALYZE violations;
ANALYZE incidents;
ANALYZE septa_stops;
ANALYZE stop_routes;
ANALYZE septa_transit_routes;

-- =====================================================================================
-- Option B (NOT an index; requires changing routes.js, so it is left commented out):
-- Q7 and Q9 aggregate all 730k violations per property on every run. Precomputing the counts in a
-- materialized view (refreshed after each data load) removes that work from the request path.
--
-- CREATE MATERIALIZED VIEW perf_property_violation_counts AS
--     SELECT p.parcel_number, p.address_normalized, p.gis_point, COUNT(v.violationnumber) AS violation_count
--     FROM properties AS p
--     JOIN violations AS v ON v.opa_account_num = p.parcel_number
--     WHERE p.gis_point IS NOT NULL
--     GROUP BY p.parcel_number, p.address_normalized, p.gis_point;
-- CREATE INDEX perf_pvc_count ON perf_property_violation_counts (violation_count DESC);
-- -- then make the violation_counts / property_violation_counts CTEs in Q7 and Q9 read from it.
-- -- Rollback: DROP MATERIALIZED VIEW IF EXISTS perf_property_violation_counts;
-- =====================================================================================
