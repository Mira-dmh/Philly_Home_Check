-- Philly HomeCheck — refresh the Q7/Q9 materialized views after re-importing any CSV
-- (properties, violations, septa_stops, stop_routes, septa_transit_routes).
--   node perf/run_sql.js perf/refresh_materialized_views.sql --confirm
-- CONCURRENTLY keeps the old rows readable while the new ones are computed (needs the unique indexes).
-- Order matters: the route view is built from the property view.
REFRESH MATERIALIZED VIEW CONCURRENTLY mv_property_violation_stats;
REFRESH MATERIALIZED VIEW CONCURRENTLY mv_route_high_violation_stats;
ANALYZE mv_property_violation_stats;
ANALYZE mv_route_high_violation_stats;
