-- Philly HomeCheck: read-only inventory of indexes, column types and table statistics.
-- Safe to run any time (SELECT only). Run with psql:
--   psql "host=<RDS host> port=5432 dbname=philly_homecheck user=<user> sslmode=require" -f perf/list_indexes.sql
-- time_queries.js also runs these statements and saves the output to results/<label>/indexes.txt.

-- 1) All indexes on the project tables (including primary keys)
SELECT tablename, indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN ('properties', 'violations', 'incidents', 'septa_stops', 'septa_transit_routes', 'stop_routes')
ORDER BY tablename, indexname;

-- 2) Types of the spatial and join columns (geometry vs geography decides which index the queries can use)
SELECT c.table_name, c.column_name, c.data_type, c.udt_name
FROM information_schema.columns AS c
WHERE c.table_schema = 'public'
  AND (c.table_name, c.column_name) IN (
      ('properties', 'gis_point'), ('properties', 'parcel_number'), ('properties', 'address_normalized'),
      ('properties', 'zip_code'), ('properties', 'market_value'),
      ('violations', 'opa_account_num'), ('violations', 'violationstatus'), ('violations', 'category'),
      ('incidents', 'geog'), ('incidents', 'incident_date'), ('incidents', 'dispatch_date_time'),
      ('septa_stops', 'geog'), ('septa_stops', 'stop_id'),
      ('stop_routes', 'stop_id'), ('stop_routes', 'route_id'),
      ('septa_transit_routes', 'route_id'))
ORDER BY c.table_name, c.column_name;

-- 3) Table size, live rows, and when statistics were last refreshed (stale stats = bad plans)
SELECT relname AS table_name,
       n_live_tup AS live_rows,
       pg_size_pretty(pg_total_relation_size(relid)) AS total_size,
       pg_size_pretty(pg_indexes_size(relid)) AS index_size,
       last_analyze, last_autoanalyze
FROM pg_stat_user_tables
WHERE schemaname = 'public'
  AND relname IN ('properties', 'violations', 'incidents', 'septa_stops', 'septa_transit_routes', 'stop_routes')
ORDER BY relname;

-- 4) PostGIS version (spatial index support)
SELECT extname, extversion FROM pg_extension WHERE extname IN ('postgis', 'pg_trgm') ORDER BY extname;
