-- =====================================================================================
-- Philly HomeCheck — materialized views for Q7 and Q9 (Option B of optimize.sql).
--
-- Q7 (/high_violation_properties) and Q9 (/high_violation_routes) take no parameters, so their
-- expensive part is the same on every request: aggregate all ~730k violations per property, then
-- run a PostGIS radius search from every high-violation property to the 14k SEPTA stops. Indexes alone
-- left Q7 at ~16 s and Q9 at ~23 s (see perf/results/after_indexes). These views precompute that work
-- once per data load; the routes then read a few thousand rows instead.
--
-- The data only changes when the CSVs are re-imported, so after every import run
--   node perf/run_sql.js perf/refresh_materialized_views.sql --confirm
-- Create once with
--   node perf/run_sql.js perf/materialized_views.sql --confirm
-- Undo with perf/rollback.sql (the routes fall back to the original SQL if the views are missing).
-- =====================================================================================

-- One row per property that has a location and at least one violation (~143k rows).
--   violation_count      = Q7's / Q9's COUNT(v.violationnumber) per parcel
--   nearby_stop_count    = Q7's COUNT(DISTINCT stop_id) for stops within 500 m (0 when none)
--   nearest_stop_meters  = Q7's ROUND(MIN(ST_Distance(...))) within 500 m (NULL when none)
-- Rewrite vs. the original CTE: violations are pre-aggregated by opa_account_num BEFORE the join
-- (144k groups instead of grouping 711k joined rows), and the stop search is a LATERAL subquery per
-- property, so the 1.4M property-stop pairs are never sorted.
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_property_violation_stats AS
WITH violation_counts AS (
    SELECT opa_account_num, COUNT(violationnumber) AS violation_count
    FROM violations
    GROUP BY opa_account_num
)
SELECT
    p.parcel_number,
    p.address_normalized,
    p.gis_point::geography AS geog,
    vc.violation_count,
    st.nearby_stop_count,
    ROUND(st.nearest_stop_meters) AS nearest_stop_meters
FROM violation_counts AS vc
JOIN properties AS p
    ON p.parcel_number = vc.opa_account_num
CROSS JOIN LATERAL (
    SELECT
        COUNT(DISTINCT s.stop_id) AS nearby_stop_count,
        MIN(ST_Distance(p.gis_point::geography, s.geog)) AS nearest_stop_meters
    FROM septa_stops AS s
    WHERE s.geog IS NOT NULL
      AND ST_DWithin(p.gis_point::geography, s.geog, 500)
) AS st
WHERE p.gis_point IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS mv_pvs_parcel ON mv_property_violation_stats (parcel_number);
CREATE INDEX IF NOT EXISTS mv_pvs_count ON mv_property_violation_stats (violation_count DESC);
CREATE INDEX IF NOT EXISTS mv_pvs_geog ON mv_property_violation_stats USING GIST (geog);

-- One row per SEPTA route: Q9's route_counts CTE (top-10% violation properties, stops within 750 m).
-- Built from mv_property_violation_stats, so refresh that view first.
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_route_high_violation_stats AS
WITH high_violation_properties AS (
    SELECT parcel_number, geog
    FROM mv_property_violation_stats
    WHERE violation_count >= (
        SELECT percentile_cont(0.9) WITHIN GROUP (ORDER BY violation_count)
        FROM mv_property_violation_stats
    )
),
nearby_stop_routes AS (
    SELECT h.parcel_number, s.stop_id, sr.route_id
    FROM high_violation_properties AS h
    JOIN septa_stops AS s
        ON s.geog IS NOT NULL
        AND ST_DWithin(h.geog, s.geog, 750)
    JOIN stop_routes AS sr
        ON sr.stop_id = s.stop_id
    GROUP BY h.parcel_number, s.stop_id, sr.route_id
)
SELECT
    r.route_id,
    r.short_name,
    r.long_name,
    COUNT(DISTINCT n.parcel_number) AS high_violation_properties_served,
    COUNT(DISTINCT n.stop_id) AS nearby_stops
FROM nearby_stop_routes AS n
JOIN septa_transit_routes AS r
    ON r.route_id = n.route_id
GROUP BY r.route_id, r.short_name, r.long_name;

CREATE UNIQUE INDEX IF NOT EXISTS mv_rhvs_route ON mv_route_high_violation_stats (route_id);

ANALYZE mv_property_violation_stats;
ANALYZE mv_route_high_violation_stats;
