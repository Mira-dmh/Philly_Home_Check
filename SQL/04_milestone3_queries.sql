-- Milestone 3 query set.  Replace the values in the first CTE of any query
-- before running it.  Q5, Q6, Q7, Q9, and Q10 are the complex queries.

-- Q1. Find one property by its OPA parcel number.
SELECT parcel_number, location, zip_code, zoning, market_value, year_built
FROM properties
WHERE parcel_number = '000000000';

-- Q2. Find residential properties in a ZIP code within a price range.
SELECT parcel_number, location, market_value, number_of_bedrooms, number_of_bathrooms
FROM properties
WHERE is_residential
  AND zip_code = '19104'
  AND market_value BETWEEN 150000 AND 700000
ORDER BY market_value DESC NULLS LAST;

-- Q3. Show a property's violation history and time to resolution.
SELECT p.parcel_number, p.location, v.violation_number, v.violation_date,
       v.violation_category, v.violation_status, v.resolution_time_days
FROM properties AS p
JOIN violations AS v ON v.property_parcel_number = p.parcel_number
WHERE p.parcel_number = '000000000'
ORDER BY v.violation_date DESC NULLS LAST;

-- Q4. Count reported incident categories by year.
SELECT EXTRACT(YEAR FROM incident_date)::INTEGER AS year,
       offense_category,
       COUNT(*) AS incident_count
FROM incidents
WHERE incident_date >= DATE '2024-01-01'
GROUP BY 1, 2
ORDER BY year DESC, incident_count DESC;

-- Q5 (complex). Compare each ZIP's violation burden and average resolution
-- time to the citywide average, restricted to ZIPs with at least 100 properties.
WITH property_totals AS (
    SELECT zip_code, COUNT(*) AS property_count
    FROM properties
    WHERE zip_code IS NOT NULL
    GROUP BY zip_code
), zip_violation_metrics AS (
    SELECT p.zip_code,
           COUNT(v.violation_number) AS violation_count,
           AVG(v.resolution_time_days) AS avg_resolution_days
    FROM properties AS p
    LEFT JOIN violations AS v ON v.property_parcel_number = p.parcel_number
    WHERE p.zip_code IS NOT NULL
    GROUP BY p.zip_code
), citywide AS (
    SELECT COUNT(*)::NUMERIC / NULLIF((SELECT COUNT(*) FROM properties), 0) AS violations_per_property
    FROM violations
)
SELECT z.zip_code, t.property_count, z.violation_count,
       ROUND(z.violation_count::NUMERIC / t.property_count, 3) AS violations_per_property,
       ROUND(z.avg_resolution_days, 1) AS avg_resolution_days,
       ROUND((z.violation_count::NUMERIC / t.property_count) - c.violations_per_property, 3) AS difference_from_citywide
FROM zip_violation_metrics AS z
JOIN property_totals AS t USING (zip_code)
CROSS JOIN citywide AS c
WHERE t.property_count >= 100
ORDER BY difference_from_citywide DESC NULLS LAST;

-- Q6 (complex). For one property, count nearby incidents by category within
-- 1 km and rank those categories by frequency.
WITH selected_property AS (
    SELECT parcel_number, location, geom
    FROM properties
    WHERE parcel_number = '000000000' AND geom IS NOT NULL
), nearby_incidents AS (
    SELECT p.parcel_number, p.location, i.offense_category,
           ST_Distance(p.geom, i.geog) AS distance_meters
    FROM selected_property AS p
    JOIN incidents AS i ON ST_DWithin(p.geom, i.geog, 1000)
), category_counts AS (
    SELECT parcel_number, location, offense_category,
           COUNT(*) AS incident_count,
           ROUND(AVG(distance_meters)) AS avg_distance_meters
    FROM nearby_incidents
    GROUP BY parcel_number, location, offense_category
)
SELECT *, DENSE_RANK() OVER (PARTITION BY parcel_number ORDER BY incident_count DESC) AS frequency_rank
FROM category_counts
ORDER BY incident_count DESC, offense_category;

-- Q7 (complex). Identify properties that have both an above-average number
-- of violations and at least one SEPTA stop within 500 m.
WITH violation_counts AS (
    SELECT p.parcel_number, p.location, p.geom, COUNT(v.violation_number) AS violation_count
    FROM properties AS p
    JOIN violations AS v ON v.property_parcel_number = p.parcel_number
    WHERE p.geom IS NOT NULL
    GROUP BY p.parcel_number, p.location, p.geom
), above_average AS (
    SELECT *
    FROM violation_counts
    WHERE violation_count > (SELECT AVG(violation_count) FROM violation_counts)
), nearby_stops AS (
    SELECT a.parcel_number, a.location, a.violation_count,
           s.stop_id, s.stop_name, ST_Distance(a.geom, s.geom) AS distance_meters
    FROM above_average AS a
    JOIN septa_stops AS s ON s.geom IS NOT NULL AND ST_DWithin(a.geom, s.geom, 500)
)
SELECT parcel_number, location, violation_count,
       COUNT(DISTINCT stop_id) AS nearby_stop_count,
       ROUND(MIN(distance_meters)) AS nearest_stop_meters
FROM nearby_stops
GROUP BY parcel_number, location, violation_count
ORDER BY violation_count DESC, nearest_stop_meters;

-- Q8. List the routes serving a named SEPTA stop.
SELECT s.stop_id, s.stop_name, r.route_short_name, r.route_long_name, r.route_type
FROM septa_stops AS s
JOIN stop_routes AS sr ON sr.stop_id = s.stop_id
JOIN septa_transit_routes AS r ON r.route_id = sr.route_id AND r.feed = sr.feed
WHERE s.stop_id = 'replace-with-stop-id'
ORDER BY r.route_short_name NULLS LAST, r.route_long_name;

-- Q9 (complex). Find routes that serve the most stops within 750 m of
-- properties whose violation count is in the top 10 percent.
WITH property_violation_counts AS (
    SELECT p.parcel_number, p.geom, COUNT(v.violation_number) AS violation_count
    FROM properties AS p
    JOIN violations AS v ON v.property_parcel_number = p.parcel_number
    WHERE p.geom IS NOT NULL
    GROUP BY p.parcel_number, p.geom
), high_violation_properties AS (
    SELECT *
    FROM property_violation_counts
    WHERE violation_count >= (SELECT percentile_cont(0.9) WITHIN GROUP (ORDER BY violation_count) FROM property_violation_counts)
), nearby_stop_routes AS (
    SELECT DISTINCT h.parcel_number, sr.stop_id, sr.route_id, sr.feed
    FROM high_violation_properties AS h
    JOIN septa_stops AS s ON s.geom IS NOT NULL AND ST_DWithin(h.geom, s.geom, 750)
    JOIN stop_routes AS sr ON sr.stop_id = s.stop_id
)
SELECT r.route_short_name, r.route_long_name, n.route_id, n.feed,
       COUNT(DISTINCT n.parcel_number) AS high_violation_properties_served,
       COUNT(DISTINCT n.stop_id) AS nearby_stops
FROM nearby_stop_routes AS n
JOIN septa_transit_routes AS r ON r.route_id = n.route_id AND r.feed = n.feed
GROUP BY r.route_short_name, r.route_long_name, n.route_id, n.feed
ORDER BY high_violation_properties_served DESC, nearby_stops DESC;

-- Q10 (complex, universal check). Return properties for which every recorded
-- violation category at that property also has an open violation.
SELECT p.parcel_number, p.location
FROM properties AS p
WHERE EXISTS (SELECT 1 FROM violations AS v WHERE v.property_parcel_number = p.parcel_number)
AND NOT EXISTS (
    SELECT 1
    FROM (
        SELECT DISTINCT violation_category FROM violations
        WHERE property_parcel_number = p.parcel_number
    ) AS categories
    WHERE NOT EXISTS (
        SELECT 1
        FROM violations AS open_v
        WHERE open_v.property_parcel_number = p.parcel_number AND open_v.violation_category = categories.violation_category
          AND COALESCE(open_v.violation_status, '') !~* 'closed|resolved|complied'
    )
)
ORDER BY p.location;
