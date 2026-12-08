-- Refresh after imports. The route view depends on the property view.

REFRESH MATERIALIZED VIEW CONCURRENTLY mv_property_violation_stats;
REFRESH MATERIALIZED VIEW CONCURRENTLY mv_route_high_violation_stats;
ANALYZE mv_property_violation_stats;
ANALYZE mv_route_high_violation_stats;
