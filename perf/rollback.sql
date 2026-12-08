-- Remove the performance indexes and materialized views.

DROP INDEX IF EXISTS perf_incidents_geog_gist;
DROP INDEX IF EXISTS perf_incidents_dispatch;
DROP INDEX IF EXISTS perf_septa_stops_geog_gist;
DROP INDEX IF EXISTS perf_properties_gis_point_gist;
DROP INDEX IF EXISTS perf_violations_opa_status;
DROP INDEX IF EXISTS perf_properties_parcel_number;
DROP INDEX IF EXISTS perf_properties_address_upper;
DROP INDEX IF EXISTS perf_stop_routes_stop_id;
DROP INDEX IF EXISTS perf_stop_routes_route_id;
DROP INDEX IF EXISTS perf_violations_resolved_cover;
DROP INDEX IF EXISTS perf_properties_zip_value;
DROP INDEX IF EXISTS perf_properties_address_trgm;
DROP MATERIALIZED VIEW IF EXISTS mv_route_high_violation_stats;
DROP MATERIALIZED VIEW IF EXISTS mv_property_violation_stats;
ANALYZE properties;
ANALYZE violations;
ANALYZE incidents;
ANALYZE septa_stops;
ANALYZE stop_routes;
ANALYZE septa_transit_routes;
