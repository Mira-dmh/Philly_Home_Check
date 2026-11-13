-- Q11 (complex). Compare two properties side by side.
-- Route: GET /compare_properties?parcel_a=...&parcel_b=...   ($1 = parcel_a, $2 = parcel_b)
--
-- For each of the two properties, returns its basic facts (value, year built, bedrooms,
-- bathrooms), its code-violation record (total, open, average resolution time compared
-- with the citywide average), crime incidents within 1 km (count and most common
-- category), and SEPTA access (stops within 500 m, nearest stop served by a route).
-- Each row also compares the property with the other one (value difference and
-- Fewer / More / Same labels).
--
-- properties.parcel_number lost its leading zero for 8-digit parcels while
-- violations.opa_account_num kept 9 digits, so the violation join uses
-- LPAD(parcel_number, 9, '0'). The two properties are selected first (primary key
-- lookup), so every later spatial / violation step only works on 2 rows.
WITH selected AS (
    SELECT
        CASE WHEN p.parcel_number = $1 THEN 'A' ELSE 'B' END AS side,
        p.parcel_number,
        LPAD(p.parcel_number, 9, '0') AS opa_account_num,
        p.address_normalized,
        p.zip_code,
        p.market_value,
        p.year_built,
        p.number_of_bedrooms,
        p.number_of_bathrooms,
        p.gis_point
    FROM properties AS p
    WHERE p.parcel_number IN ($1, $2)
),

-- Citywide average resolution time over violations with valid dates (same rule as Q5)
city_resolution AS (
    SELECT AVG(
               EXTRACT(EPOCH FROM (violationresolutiondate - violationdate)) / 86400.0
           ) AS city_avg_days
    FROM violations
    WHERE violationresolutiondate IS NOT NULL
      AND violationdate IS NOT NULL
      AND violationresolutiondate >= violationdate
),

violation_stats AS (
    SELECT
        s.parcel_number,
        COUNT(v.violationnumber) AS total_violations,
        COUNT(*) FILTER (WHERE v.violationstatus = 'OPEN') AS open_violations,
        AVG(
            EXTRACT(EPOCH FROM (v.violationresolutiondate - v.violationdate)) / 86400.0
        ) FILTER (WHERE v.violationresolutiondate >= v.violationdate) AS avg_resolution_days,
        MAX(v.violationdate) AS latest_violation_date
    FROM selected AS s
    LEFT JOIN violations AS v
        ON v.opa_account_num = s.opa_account_num
    GROUP BY s.parcel_number
),

-- Incidents within 1 km, counted per offense category
nearby_incident_categories AS (
    SELECT
        s.parcel_number,
        i.offense_category,
        COUNT(*) AS incident_count
    FROM selected AS s
    JOIN incidents AS i
        ON i.geog IS NOT NULL
        AND ST_DWithin(s.gis_point::geography, i.geog, 1000)
    GROUP BY s.parcel_number, i.offense_category
),

incident_stats AS (
    SELECT
        parcel_number,
        SUM(incident_count)::INTEGER AS incidents_within_1km,
        (ARRAY_AGG(offense_category ORDER BY incident_count DESC, offense_category))[1]
            AS top_offense_category,
        MAX(incident_count) AS top_offense_count
    FROM nearby_incident_categories
    GROUP BY parcel_number
),

-- SEPTA stops within 500 m
stop_stats AS (
    SELECT
        s.parcel_number,
        COUNT(st.stop_id) AS stops_within_500m
    FROM selected AS s
    JOIN septa_stops AS st
        ON st.geog IS NOT NULL
        AND ST_DWithin(s.gis_point::geography, st.geog, 500)
    GROUP BY s.parcel_number
),

combined AS (
    SELECT
        s.side,
        s.parcel_number,
        s.address_normalized,
        s.zip_code,
        s.market_value,
        s.year_built,
        s.number_of_bedrooms,
        s.number_of_bathrooms,
        COALESCE(vs.total_violations, 0) AS total_violations,
        COALESCE(vs.open_violations, 0) AS open_violations,
        ROUND(vs.avg_resolution_days::NUMERIC, 2) AS avg_resolution_days,
        ROUND(cr.city_avg_days::NUMERIC, 2) AS city_avg_resolution_days,
        vs.latest_violation_date,
        CASE WHEN s.gis_point IS NULL THEN NULL
             ELSE COALESCE(ist.incidents_within_1km, 0) END AS incidents_within_1km,
        ist.top_offense_category,
        ist.top_offense_count,
        CASE WHEN s.gis_point IS NULL THEN NULL
             ELSE COALESCE(ss.stops_within_500m, 0) END AS stops_within_500m,
        ns.stop_name AS nearest_stop_name,
        ns.distance_meters AS nearest_stop_meters
    FROM selected AS s
    CROSS JOIN city_resolution AS cr
    LEFT JOIN violation_stats AS vs ON vs.parcel_number = s.parcel_number
    LEFT JOIN incident_stats AS ist ON ist.parcel_number = s.parcel_number
    LEFT JOIN stop_stats AS ss ON ss.parcel_number = s.parcel_number
    -- Nearest stop served by at least one route (KNN search on the GiST index)
    LEFT JOIN LATERAL (
        SELECT
            st.stop_name,
            ROUND(ST_Distance(s.gis_point::geography, st.geog)) AS distance_meters
        FROM septa_stops AS st
        WHERE st.geog IS NOT NULL
          AND EXISTS (SELECT 1 FROM stop_routes AS sr WHERE sr.stop_id = st.stop_id)
        ORDER BY st.geog <-> s.gis_point::geography
        LIMIT 1
    ) AS ns ON s.gis_point IS NOT NULL
)

SELECT
    c.*,
    ROUND(c.avg_resolution_days - c.city_avg_resolution_days, 2) AS resolution_vs_city_days,
    c.market_value - o.market_value AS value_difference,
    CASE WHEN c.total_violations < o.total_violations THEN 'Fewer'
         WHEN c.total_violations > o.total_violations THEN 'More'
         ELSE 'Same' END AS violations_vs_other,
    CASE WHEN c.open_violations < o.open_violations THEN 'Fewer'
         WHEN c.open_violations > o.open_violations THEN 'More'
         ELSE 'Same' END AS open_violations_vs_other,
    CASE WHEN c.incidents_within_1km IS NULL OR o.incidents_within_1km IS NULL THEN NULL
         WHEN c.incidents_within_1km < o.incidents_within_1km THEN 'Fewer'
         WHEN c.incidents_within_1km > o.incidents_within_1km THEN 'More'
         ELSE 'Same' END AS incidents_vs_other,
    CASE WHEN c.stops_within_500m IS NULL OR o.stops_within_500m IS NULL THEN NULL
         WHEN c.stops_within_500m > o.stops_within_500m THEN 'More'
         WHEN c.stops_within_500m < o.stops_within_500m THEN 'Fewer'
         ELSE 'Same' END AS stops_vs_other
FROM combined AS c
JOIN combined AS o
    ON o.side <> c.side
ORDER BY c.side;
