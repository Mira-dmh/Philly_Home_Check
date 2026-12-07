const { Pool, types } = require('pg');
const config = require('./config');
const { queryString, parseIsoDate, isNumber, parsePagination } = require('./validation');

// Override the default parsing for BIGINT (PostgreSQL type ID 20) so COUNT(*) comes back as a number
types.setTypeParser(20, val => parseInt(val, 10)); // DO NOT DELETE THIS (same as HW4)
// NUMERIC (type ID 1700) is returned as a string by default; parse it so market_value,
// bathrooms and the ROUND(...) results come back as JSON numbers.
types.setTypeParser(1700, val => parseFloat(val));

// Create PostgreSQL connection using the database credentials from config.js, which reads
// config.json locally (gitignored, see philly-homecheck-site/README.md) or environment variables when deployed
const connection = new Pool({
  host: config.rds_host,
  user: config.rds_user,
  password: config.rds_password,
  port: config.rds_port,
  database: config.rds_db,
  ssl: {
    rejectUnauthorized: false,
  },
  connectionTimeoutMillis: 10000,
  // Long-running analytic queries (Q7, Q9) are cancelled by Postgres after this many ms
  statement_timeout: Number(config.statement_timeout_ms ?? 120000),
});
connection.connect((err, client, release) => {
  if (err) return console.log(err);
  release();
});

/***********
 * HELPERS *
 ***********/

// Optional pagination, same convention as HW4 (page is 1-indexed, page_size defaults to 10).
// If page is not given, all rows are returned. Values are appended as placeholders, never concatenated.
// `paging` comes from parsePagination() (validation.js), which the route has already checked.
const paginate = (sql, params, paging) => {
  if (!paging.page) return { sql, params };
  const n = params.length;
  return {
    sql: `${sql}\nLIMIT $${n + 1} OFFSET $${n + 2}`,
    params: [...params, paging.pageSize, (paging.page - 1) * paging.pageSize],
  };
};

// A failed query is a 500, except PostgreSQL "data exception" errors (SQLSTATE class 22, for example a
// NUL byte, an out-of-range number or an impossible date in a parameter): the caller sent a value the
// database cannot use, so that is a 400. Routes validate first; this is the safety net.
const dbError = (res, err) => {
  console.log(err);
  if (err && typeof err.code === 'string' && err.code.startsWith('22')) {
    return res.status(400).json({ error: 'Invalid parameter value' });
  }
  res.status(500).json({ error: 'Database error' });
};

const badRequest = (res, message) => res.status(400).json({ error: message });

// Q7 and Q9 take no parameters. They read the materialized views from perf/materialized_views.sql
// (well under a second); without the views they scan every property/violation (~20 s each on RDS).
// The full result is still cached in memory for CACHE_TTL_MS as a safety net, so paging through
// the table in the client does not re-run the query for every page.
const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map();
// Requests that arrive while the query is still running share the same pending query
// instead of each starting another ~20 s scan (several at once can exceed the statement timeout).
const pending = new Map();
// 42P01 = undefined_table: the materialized view has not been created (or was rolled back),
// so run the original query on the base tables instead.
const queryWithFallback = (sql, fallbackSql) => connection.query(sql).catch(err => {
  if (fallbackSql && err && err.code === '42P01') {
    console.log(`materialized view missing (${err.message}); using the original query`);
    return connection.query(fallbackSql);
  }
  throw err;
});
const cachedRows = async (key, sql, fallbackSql) => {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.time < CACHE_TTL_MS) return hit.rows;
  if (!pending.has(key)) {
    pending.set(key, queryWithFallback(sql, fallbackSql)
      .then(data => {
        cache.set(key, { time: Date.now(), rows: data.rows });
        return data.rows;
      })
      .finally(() => pending.delete(key)));
  }
  return pending.get(key);
};
// Same page/page_size convention as paginate(), applied to an in-memory array
const pageRows = (rows, paging) => {
  if (!paging.page) return rows;
  return rows.slice((paging.page - 1) * paging.pageSize, paging.page * paging.pageSize);
};

/**********
 * ROUTES *
 **********/

// Inspect the connected table rather than relying on CSV or legacy ORM column names.
let propertyProjection;
const getPropertyProjection = async () => {
  if (!propertyProjection) {
    propertyProjection = connection.query(`
      SELECT a.attname AS name, t.typname AS type
      FROM pg_attribute a
      JOIN pg_type t ON t.oid = a.atttypid
      WHERE a.attrelid = 'properties'::regclass
        AND a.attnum > 0 AND NOT a.attisdropped
      ORDER BY a.attnum
    `).then(({ rows }) => rows.map(({ name, type }) => {
      const identifier = '"' + name.replace(/"/g, '""') + '"';
      return type === 'geography' || type === 'geometry'
        ? `ST_AsGeoJSON(${identifier}::geometry)::json AS ${identifier}`
        : identifier;
    }).join(', ')).catch(err => {
      propertyProjection = undefined;
      throw err;
    });
  }
  return propertyProjection;
};

/*****************************************************************************
 * Route 1 (Q1) - one property
 * Endpoint:   GET /property/:parcel_number   (server.js pads 8-digit values to 9 digits first)
 * Params:     parcel_number: 9-digit OPA parcel number (route parameter)
 * Answers:    All stored attributes of one property (address, ZIP, value, rooms, year built, location).
 * Tables:     properties (primary-key lookup). The column list is read from the catalog once, and the
 *             geography column gis_point is returned as GeoJSON.
 * Returns:    200 object | 404 if the parcel does not exist | 500 on a database error
 * Speed:      Primary-key index lookup.
 ****************************************************************************/
const property = async function(req, res) {
  try {
    const data = await connection.query(`
      SELECT ${await getPropertyProjection()}
      FROM properties
      WHERE parcel_number = $1
    `, [req.params.parcel_number]);
    if (!data.rows.length) {
      return res.status(404).json({ error: 'Property not found' });
    }
    res.json(data.rows[0]);
  } catch (err) {
    dbError(res, err);
  }
}

/*****************************************************************************
 * Route 2 (Q2) - homes in a ZIP code within a value range
 * Endpoint:   GET /properties?zip_code=19104&min_value=150000&max_value=700000[&page=1&page_size=10]
 * Params:     zip_code (default 19104), min_value / max_value (defaults 150000 / 700000, must be numbers),
 *             optional page (1-indexed) and page_size (default 10); without page all rows are returned
 * Answers:    Properties in one ZIP code whose assessed market value is in the range, most expensive first.
 * Tables:     properties
 * Speed:      Composite index perf_properties_zip_value (zip_code, market_value DESC) serves filter and sort.
 * Returns:    200 array | 400 if the values are not numbers, min_value > max_value, or page/page_size are invalid | 500
 ****************************************************************************/
const properties = async function(req, res) {
  const rawZip = queryString(req.query.zip_code);   // undefined = absent, null = array/object
  const zipCode = rawZip === undefined ? '19104' : rawZip;
  const minValue = req.query.min_value ?? 150000;
  const maxValue = req.query.max_value ?? 700000;
  if (zipCode === null || zipCode.length > 10) {
    return badRequest(res, 'zip_code must be a single value of at most 10 characters');
  }
  if (!isNumber(minValue) || !isNumber(maxValue)) {
    return badRequest(res, 'min_value and max_value must be numbers');
  }
  if (Number(minValue) > Number(maxValue)) {
    return badRequest(res, 'min_value must be less than or equal to max_value');
  }
  const paging = parsePagination(req.query);
  if (paging.error) return badRequest(res, paging.error);

  try {
    const { sql, params } = paginate(`
      SELECT ${await getPropertyProjection()}
      FROM properties
      WHERE zip_code = $1
        AND market_value BETWEEN $2 AND $3
      ORDER BY market_value DESC NULLS LAST, parcel_number`, [zipCode, minValue, maxValue], paging);

    const data = await connection.query(sql, params);
    res.json(data.rows);
  } catch (err) {
    dbError(res, err);
  }
}

/*****************************************************************************
 * Route 3 (Q3) - violations of one property by category
 * Endpoint:   GET /property_violations/:opa_account_num
 * Params:     opa_account_num: 9-digit OPA account number (equals properties.parcel_number)
 * Answers:    How many L&I code violations the property has in each category, most frequent first.
 * Tables:     violations (filtered on opa_account_num, no join)
 * Speed:      Index perf_violations_opa_status (opa_account_num, violationstatus).
 ****************************************************************************/
const property_violations = async function(req, res) {
  try {
    const data = await connection.query(`
      SELECT
          opa_account_num,
          category,
          COUNT(*) AS violation_count
      FROM Violations
      WHERE opa_account_num = $1
      GROUP BY opa_account_num, category
      ORDER BY violation_count DESC
    `, [req.params.opa_account_num]);
    res.json(data.rows);
  } catch (err) {
    dbError(res, err);
  }
}

/*****************************************************************************
 * Route 4 (Q4) - crime incidents per offense category and year
 * Endpoint:   GET /incident_categories[?start_date=2026-01-01[&end_date=2026-12-31]]
 * Params:     start_date: YYYY-MM-DD (default 2026-01-01) and optional end_date: YYYY-MM-DD, both inclusive and
 *             read as America/New_York calendar days. Both must be real calendar dates (2026-13-45 and
 *             2026-02-29 are rejected) and start_date <= end_date.
 * Answers:    Citywide number of incidents per offense category per year in the date range (Safety page).
 * Tables:     incidents (aggregate with GROUP BY year, category). The table stores one timestamp,
 *             dispatch_date_time (a UTC wall clock in a timestamp column), and no derived date columns (3NF);
 *             schema.sql defines the view incidents_local with the local date, time and hour.
 * Optimized:  The date range is turned into UTC bounds once (local midnight of start_date, and local midnight
 *             after end_date) and compared with dispatch_date_time itself, so the filter is a plain range
 *             condition that the B-tree index perf_incidents_dispatch (perf/optimize.sql) can serve. Converting
 *             every row to local time just to filter (WHERE local_date >= ...) cannot use an index. Live RDS,
 *             EXPLAIN ANALYZE, median of 5 runs: without the index, one day 67.6 -> 11.2 ms, one month 77.4 ->
 *             22.0 ms, default call 185.8 -> 129.7 ms. After perf_incidents_dispatch was created on live RDS
 *             (Dec 7): one day 0.61 ms (bitmap index scan), one month 14.1 ms (bitmap index scan), default call
 *             128.5 ms (still a sequential scan: the default range matches almost every row). The year in the
 *             SELECT list is still converted per row.
 * Returns:    200 array | 400 for a bad or reversed date | 500
 ****************************************************************************/
// Local (America/New_York) calendar time of an incident, computed from the one stored timestamp (UTC).
const INCIDENT_LOCAL_TIME = "(dispatch_date_time AT TIME ZONE 'UTC' AT TIME ZONE 'America/New_York')";
// UTC wall-clock instant at which a New York calendar day starts. A date has no time zone, so
// date::timestamp is read as New York local midnight (-> timestamptz) and AT TIME ZONE 'UTC' turns that instant
// into the UTC wall clock that dispatch_date_time holds. Midnight always exists in New York (the DST
// change is at 2 a.m.), so the conversion is never ambiguous.
const NY_DAY_START_AS_UTC = (placeholder) =>
  `((${placeholder}::date)::timestamp AT TIME ZONE 'America/New_York' AT TIME ZONE 'UTC')`;
// First instant after end_date's New York day (end_date is inclusive, the bound is exclusive)
const NY_NEXT_DAY_START_AS_UTC = (placeholder) =>
  `((${placeholder}::date + 1)::timestamp AT TIME ZONE 'America/New_York' AT TIME ZONE 'UTC')`;

const incident_categories = async function(req, res) {
  const rawStart = queryString(req.query.start_date);   // undefined = absent, null = array/object
  const startDate = parseIsoDate(rawStart === undefined ? '2026-01-01' : rawStart);
  if (!startDate) {
    return badRequest(res, 'start_date must be a valid calendar date in YYYY-MM-DD format');
  }
  const rawEnd = queryString(req.query.end_date);
  const endDate = rawEnd === undefined ? null : parseIsoDate(rawEnd);
  if (rawEnd !== undefined && !endDate) {
    return badRequest(res, 'end_date must be a valid calendar date in YYYY-MM-DD format');
  }
  if (endDate && startDate > endDate) {
    return badRequest(res, 'start_date must be on or before end_date');
  }
  try {
    const params = endDate ? [startDate, endDate] : [startDate];
    const data = await connection.query(`
      SELECT EXTRACT(YEAR FROM ${INCIDENT_LOCAL_TIME})::INTEGER AS year,
             offense_category,
             COUNT(*) AS incident_count
      FROM incidents
      WHERE dispatch_date_time >= ${NY_DAY_START_AS_UTC('$1')}
        ${endDate ? `AND dispatch_date_time < ${NY_NEXT_DAY_START_AS_UTC('$2')}` : ''}
      GROUP BY 1, 2
      ORDER BY year DESC, incident_count DESC, offense_category
    `, params);
    res.json(data.rows);
  } catch (err) {
    dbError(res, err);
  }
}

/*****************************************************************************
 * Route 5 (Q5, complex) - resolution time versus the citywide average
 * Endpoint:   GET /resolution_time/:opa_account_num
 * Params:     opa_account_num: 9-digit OPA account number
 * Answers:    For each violation category of this property: the average days from violation to resolution,
 *             the citywide average for the same category, the difference and Above/Below/Equal.
 * Tables:     violations only: CTE property_avg (this property) joined to CTE city_avg (all resolved violations).
 * Optimized:  city_avg is computed only for the categories the property has, and can use the partial
 *             covering index perf_violations_resolved_cover (index-only scan). Before the rewrite the average
 *             for every category was materialized first: 0.84 s -> 0.37 s.
 ****************************************************************************/
const resolution_time = async function(req, res) {
  try {
    const data = await connection.query(`
      WITH property_avg AS (
          SELECT
              opa_account_num,
              category,
              COUNT(*) AS violations_with_resolution_time,
              AVG(
                  EXTRACT(EPOCH FROM (violationresolutiondate - violationdate)) / 86400.0
              ) AS property_avg_days
          FROM violations
          WHERE opa_account_num = $1
            AND violationresolutiondate IS NOT NULL
            AND violationdate IS NOT NULL
            AND violationresolutiondate >= violationdate
          GROUP BY opa_account_num, category
      ),
      city_avg AS (
          SELECT
              category,
              AVG(
                  EXTRACT(EPOCH FROM (violationresolutiondate - violationdate)) / 86400.0
              ) AS city_avg_days
          FROM violations
          WHERE category IN (SELECT category FROM property_avg)
            AND violationresolutiondate IS NOT NULL
            AND violationdate IS NOT NULL
            AND violationresolutiondate >= violationdate
          GROUP BY category
      )
      SELECT
          p.opa_account_num,
          p.category,
          p.violations_with_resolution_time,
          ROUND(p.property_avg_days::NUMERIC, 2)
              AS property_avg_resolution_days,
          ROUND(c.city_avg_days::NUMERIC, 2)
              AS city_avg_resolution_days,
          ROUND(
              (p.property_avg_days - c.city_avg_days)::NUMERIC,
              2
          ) AS difference_days,
          CASE
              WHEN p.property_avg_days > c.city_avg_days
                  THEN 'Above Average'
              WHEN p.property_avg_days < c.city_avg_days
                  THEN 'Below Average'
              ELSE 'Equal to Average'
          END AS comparison
      FROM property_avg p
      JOIN city_avg c
          ON p.category = c.category
      ORDER BY p.property_avg_days DESC
    `, [req.params.opa_account_num]);
    res.json(data.rows);
  } catch (err) {
    dbError(res, err);
  }
}

/*****************************************************************************
 * Route 6 (Q6, complex) - crime near a property
 * Endpoint:   GET /nearby_incidents/:parcel_number[?radius_meters=1000]
 * Params:     parcel_number; radius_meters in metres, > 0 and <= 5000 (default 1000)
 * Answers:    Incidents within the radius of the property, counted per offense category with the average
 *             distance, ranked with DENSE_RANK (most frequent category = rank 1).
 * Tables:     properties (the selected point) spatially joined to incidents with ST_DWithin on geography.
 * Optimized:  GiST index perf_incidents_geog_gist on incidents.geog: 0.15 s -> 0.01 s (1 km).
 * Returns:    200 array (empty if the property has no coordinates) | 400 | 500
 ****************************************************************************/
const nearby_incidents = async function(req, res) {
  const radius = req.query.radius_meters ?? 1000;
  if (!isNumber(radius) || Number(radius) <= 0 || Number(radius) > 5000) {
    return badRequest(res, 'radius_meters must be a number between 0 and 5000');
  }
  try {
    const data = await connection.query(`
      WITH selected_property AS (
          SELECT parcel_number, address_normalized, gis_point
          FROM properties
          WHERE parcel_number = $1 AND gis_point IS NOT NULL
      ), nearby_incidents AS (
          SELECT p.parcel_number, p.address_normalized, i.offense_category,
                 ST_Distance(p.gis_point, i.geog) AS distance_meters
          FROM selected_property AS p
          JOIN incidents AS i ON ST_DWithin(p.gis_point, i.geog, $2)
      ), category_counts AS (
          SELECT parcel_number, address_normalized, offense_category,
                 COUNT(*) AS incident_count,
                 ROUND(AVG(distance_meters)) AS avg_distance_meters
          FROM nearby_incidents
          GROUP BY parcel_number, address_normalized, offense_category
      )
      SELECT *, DENSE_RANK() OVER (
          PARTITION BY parcel_number ORDER BY incident_count DESC
      ) AS frequency_rank
      FROM category_counts
      ORDER BY incident_count DESC, offense_category
    `, [req.params.parcel_number, Number(radius)]);
    res.json(data.rows);
  } catch (err) {
    dbError(res, err);
  }
}

// Original Q7 SQL (computes everything from the base tables, ~20 s). Used only when the
// materialized views from perf/materialized_views.sql are missing, so the route keeps working.
const Q7_LEGACY_SQL = `
      WITH violation_counts AS (
          SELECT
              p.parcel_number,
              p.address_normalized,
              p.gis_point,
              COUNT(v.violationnumber) AS violation_count
          FROM properties AS p
          JOIN violations AS v
              ON v.opa_account_num = p.parcel_number
          WHERE p.gis_point IS NOT NULL
          GROUP BY
              p.parcel_number,
              p.address_normalized,
              p.gis_point
      ),
      above_average AS (
          SELECT *
          FROM violation_counts
          WHERE violation_count > (
              SELECT AVG(violation_count)
              FROM violation_counts
          )
      ),
      nearby_stops AS (
          SELECT
              a.parcel_number,
              a.address_normalized,
              a.violation_count,
              s.stop_id,
              ST_Distance(
                  a.gis_point::geography,
                  s.geog
              ) AS distance_meters
          FROM above_average AS a
          JOIN septa_stops AS s
              ON s.geog IS NOT NULL
              AND ST_DWithin(
                  a.gis_point::geography,
                  s.geog,
                  500
              )
      )
      SELECT
          parcel_number,
          address_normalized,
          violation_count,
          COUNT(DISTINCT stop_id) AS nearby_stop_count,
          ROUND(MIN(distance_meters)) AS nearest_stop_meters
      FROM nearby_stops
      GROUP BY
          parcel_number,
          address_normalized,
          violation_count
      ORDER BY
          violation_count DESC,
          nearest_stop_meters,
          parcel_number`;

/*****************************************************************************
 * Route 7 (Q7, complex) - properties with many violations close to transit
 * Endpoint:   GET /high_violation_properties[?page=1&page_size=10]
 * Params:     optional page / page_size, applied to the cached result in memory (pageRows)
 * Answers:    Properties whose violation count is above the citywide average per violating property and that
 *             have at least one SEPTA stop within 500 m, with stop count and nearest-stop distance.
 * Tables:     mv_property_violation_stats (materialized view built from properties, violations and
 *             septa_stops by perf/materialized_views.sql). Q7_LEGACY_SQL is the original query on the base tables.
 * Optimized:  Materialized view + 10-minute in-memory cache: 20.31 s -> 0.23 s. If the view is missing
 *             (error 42P01) queryWithFallback runs the legacy SQL (~20 s) so the route keeps working.
 *             parcel_number is the last ORDER BY key so pagination order is stable.
 ****************************************************************************/
const high_violation_properties = async function(req, res) {
  const sql = `
      SELECT
          parcel_number,
          address_normalized,
          violation_count,
          nearby_stop_count,
          nearest_stop_meters
      FROM mv_property_violation_stats
      WHERE nearby_stop_count > 0
        AND violation_count > (
            SELECT AVG(violation_count)
            FROM mv_property_violation_stats
        )
      ORDER BY
          violation_count DESC,
          nearest_stop_meters,
          parcel_number`;

  const paging = parsePagination(req.query);
  if (paging.error) return badRequest(res, paging.error);
  try {
    const rows = await cachedRows('q7', sql, Q7_LEGACY_SQL);
    res.json(pageRows(rows, paging));
  } catch (err) {
    dbError(res, err);
  }
}

/*****************************************************************************
 * Route 8 (Q8) - routes serving one SEPTA stop
 * Endpoint:   GET /stop_routes/:stop_id
 * Params:     stop_id: GTFS stop ID such as bus_10 (chosen from the /search_stops autocomplete)
 * Answers:    Every SEPTA route (short name, long name, route type) that stops at the stop.
 * Tables:     septa_stops JOIN stop_routes JOIN septa_transit_routes
 ****************************************************************************/
const stop_routes = async function(req, res) {
  try {
    const data = await connection.query(`
      SELECT s.stop_id, s.stop_name, r.short_name, r.long_name, r.route_type
      FROM septa_stops AS s
      JOIN stop_routes AS sr
          ON sr.stop_id = s.stop_id
      JOIN septa_transit_routes AS r
          ON r.route_id = sr.route_id
      WHERE s.stop_id = $1
      ORDER BY r.short_name NULLS LAST, r.long_name
    `, [req.params.stop_id]);
    res.json(data.rows);
  } catch (err) {
    dbError(res, err);
  }
}

// Original Q9 SQL (computes everything from the base tables, ~20 s). Used only when the
// materialized views from perf/materialized_views.sql are missing, so the route keeps working.
const Q9_LEGACY_SQL = `
      WITH property_violation_counts AS (
          SELECT
              p.parcel_number,
              p.gis_point,
              COUNT(v.violationnumber) AS violation_count
          FROM properties AS p
          JOIN violations AS v
              ON v.opa_account_num = p.parcel_number
          WHERE p.gis_point IS NOT NULL
          GROUP BY p.parcel_number, p.gis_point
      ),
      high_violation_properties AS (
          SELECT *
          FROM property_violation_counts
          WHERE violation_count >= (
              SELECT percentile_cont(0.9)
                  WITHIN GROUP (ORDER BY violation_count)
              FROM property_violation_counts
          )
      ),
      nearby_stop_routes AS (
          SELECT DISTINCT
              h.parcel_number,
              s.stop_id,
              sr.route_id
          FROM high_violation_properties AS h
          JOIN septa_stops AS s
              ON s.geog IS NOT NULL
              AND ST_DWithin(
                  h.gis_point::geography,
                  s.geog,
                  750
              )
          JOIN stop_routes AS sr
              ON sr.stop_id = s.stop_id
      ),
      route_counts AS (
          SELECT
              r.route_id,
              r.short_name,
              r.long_name,
              COUNT(DISTINCT n.parcel_number)
                  AS high_violation_properties_served,
              COUNT(DISTINCT n.stop_id)
                  AS nearby_stops
          FROM nearby_stop_routes AS n
          JOIN septa_transit_routes AS r
              ON r.route_id = n.route_id
          GROUP BY r.route_id, r.short_name, r.long_name
      )
      SELECT
          *,
          DENSE_RANK() OVER (
              ORDER BY high_violation_properties_served DESC,
                       nearby_stops DESC
          ) AS route_rank
      FROM route_counts
      ORDER BY route_rank, route_id`;

/*****************************************************************************
 * Route 9 (Q9, complex) - routes that pass the most problem properties
 * Endpoint:   GET /high_violation_routes[?page=1&page_size=10]
 * Params:     optional page / page_size, applied to the cached result in memory
 * Answers:    SEPTA routes ranked by how many top-10% violation properties (90th percentile of violation count)
 *             have one of the route's stops within 750 m; ties are broken by the number of nearby stops.
 * Tables:     mv_route_high_violation_stats (one row per route, derived from mv_property_violation_stats,
 *             septa_stops, stop_routes and septa_transit_routes). Q9_LEGACY_SQL is the original query.
 * Optimized:  Materialized view + cache: 23.52 s -> 0.0002 s. Only the DENSE_RANK window runs per request.
 *             Falls back to the legacy SQL if the view is missing (error 42P01).
 ****************************************************************************/
const high_violation_routes = async function(req, res) {
  const sql = `
      SELECT
          route_id,
          short_name,
          long_name,
          high_violation_properties_served,
          nearby_stops,
          DENSE_RANK() OVER (
              ORDER BY high_violation_properties_served DESC,
                       nearby_stops DESC
          ) AS route_rank
      FROM mv_route_high_violation_stats
      ORDER BY route_rank, route_id`;

  const paging = parsePagination(req.query);
  if (paging.error) return badRequest(res, paging.error);
  try {
    const rows = await cachedRows('q9', sql, Q9_LEGACY_SQL);
    res.json(pageRows(rows, paging));
  } catch (err) {
    dbError(res, err);
  }
}

/*****************************************************************************
 * Route 10 (Q10, complex) - open violations at an address
 * Endpoint:   GET /open_violations?address=912 S 58TH ST
 * Params:     address (required, matched case-insensitively against properties.address_normalized)
 * Answers:    Open violations at that address grouped by category: count, oldest violation date and its age
 *             in days (computed in America/New_York).
 * Tables:     properties (address lookup) JOIN violations (violationstatus = 'OPEN') through
 *             violations.opa_account_num = properties.parcel_number.
 * Optimized:  Expression index perf_properties_address_upper on UPPER(TRIM(address_normalized)) and index
 *             perf_violations_opa_status: 0.50 s -> 0.0002 s.
 * Returns:    200 array | 400 if address is missing | 500
 ****************************************************************************/
const open_violations = async function(req, res) {
  const address = queryString(req.query.address);
  if (!address || !address.trim()) {
    return badRequest(res, 'address query parameter is required (a single value)');
  }
  try {
    const data = await connection.query(`
      WITH selected_property AS (
          SELECT parcel_number, address_normalized
          FROM properties
          WHERE UPPER(TRIM(address_normalized)) =
                UPPER(TRIM($1))
      ),
      open_violations AS (
          SELECT
              p.parcel_number,
              p.address_normalized,
              v.category,
              v.violationdate
          FROM selected_property p
          JOIN violations v
              ON v.opa_account_num = p.parcel_number
          WHERE v.violationstatus = 'OPEN'
      )
      SELECT
          parcel_number,
          address_normalized,
          category,
          COUNT(*) AS open_violation_count,
          MIN(violationdate) AS oldest_violation_date,
          CURRENT_DATE -
              (MIN(violationdate) AT TIME ZONE 'America/New_York')::DATE
              AS oldest_violation_age_days
      FROM open_violations
      GROUP BY parcel_number, address_normalized, category
      ORDER BY open_violation_count DESC,
               oldest_violation_age_days DESC
    `, [address]);
    res.json(data.rows);
  } catch (err) {
    dbError(res, err);
  }
}

/*********************************************************************
 * AUXILIARY ROUTES (not part of Q1-Q10)                             *
 * Users don't know OPA parcel numbers or SEPTA stop IDs, so the     *
 * client searches by address / stop name with these routes and then *
 * passes the parcel number / stop ID to the Q1-Q10 routes above.    *
 *********************************************************************/

// Escape the LIKE wildcards % and _ (and the escape character \) in user input,
// so a search for "50%" matches the literal text instead of acting as a pattern.
const escapeLike = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

// Validates the optional limit query parameter (default 10, at most 25)
const parseLimit = (limit) => {
  if (limit === undefined) return 10;
  if (!isNumber(limit) || !Number.isInteger(Number(limit)) || Number(limit) < 1 || Number(limit) > 25) return null;
  return Number(limit);
};

/*****************************************************************************
 * Auxiliary route A1 - address autocomplete
 * Endpoint:   GET /search_properties?address=58th st[&limit=10]
 * Params:     address (at least 2 characters, "contains" match, LIKE wildcards escaped); limit 1-25 (default 10)
 * Answers:    Matching addresses, those that start with the text first. Condo units that share an address and ZIP
 *             are grouped (parcel_count) and one parcel_number is returned.
 * Tables:     properties; trigram GIN index perf_properties_address_trgm serves ILIKE '%text%'.
 ****************************************************************************/
const search_properties = async function(req, res) {
  const address = (queryString(req.query.address) ?? '').trim();
  const limit = parseLimit(req.query.limit);
  if (address.length < 2) {
    return badRequest(res, 'address must contain at least 2 characters');
  }
  if (limit === null) {
    return badRequest(res, 'limit must be an integer between 1 and 25');
  }
  try {
    const data = await connection.query(`
      SELECT
          MIN(parcel_number) AS parcel_number,
          address_normalized,
          zip_code,
          COUNT(*) AS parcel_count
      FROM properties
      WHERE address_normalized ILIKE '%' || $1 || '%'
      GROUP BY address_normalized, zip_code
      ORDER BY (address_normalized ILIKE $1 || '%') DESC,
               address_normalized,
               zip_code
      LIMIT $2
    `, [escapeLike(address), limit]);
    res.json(data.rows);
  } catch (err) {
    dbError(res, err);
  }
}

/*****************************************************************************
 * Auxiliary route A2 - SEPTA stop autocomplete
 * Endpoint:   GET /search_stops?name=30th st[&limit=10]
 * Params:     name (at least 2 characters, "contains" match); limit 1-25 (default 10)
 * Answers:    Stops matching the name, with the routes that serve each one. Only stops served by at least one
 *             route are returned (station entrances and elevators are skipped).
 * Tables:     septa_stops JOIN stop_routes JOIN septa_transit_routes
 ****************************************************************************/
const search_stops = async function(req, res) {
  const name = (queryString(req.query.name) ?? '').trim();
  const limit = parseLimit(req.query.limit);
  if (name.length < 2) {
    return badRequest(res, 'name must contain at least 2 characters');
  }
  if (limit === null) {
    return badRequest(res, 'limit must be an integer between 1 and 25');
  }
  try {
    const data = await connection.query(`
      SELECT
          s.stop_id,
          s.stop_name,
          STRING_AGG(DISTINCT r.short_name, ', ') AS routes,
          MIN(r.route_type) AS route_type
      FROM septa_stops AS s
      JOIN stop_routes AS sr
          ON sr.stop_id = s.stop_id
      JOIN septa_transit_routes AS r
          ON r.route_id = sr.route_id
      WHERE s.stop_name ILIKE '%' || $1 || '%'
      GROUP BY s.stop_id, s.stop_name
      ORDER BY (s.stop_name ILIKE $1 || '%') DESC,
               s.stop_name,
               s.stop_id
      LIMIT $2
    `, [escapeLike(name), limit]);
    res.json(data.rows);
  } catch (err) {
    dbError(res, err);
  }
}

/*****************************************************************************
 * Auxiliary route A3 - SEPTA stops near a property
 * Endpoint:   GET /nearby_stops/:parcel_number[?radius_meters=500&limit=10]
 * Params:     parcel_number; radius_meters > 0 and <= 2000 (default 500); limit 1-25 (default 10)
 * Answers:    Stops within the radius, nearest first, with their routes (used for "Transit stops near this home").
 * Tables:     properties spatially joined (ST_DWithin) to septa_stops, LEFT JOIN stop_routes and septa_transit_routes.
 *             GiST index septa_stops_geog_idx.
 ****************************************************************************/
const nearby_stops = async function(req, res) {
  const radius = req.query.radius_meters ?? 500;
  const limit = parseLimit(req.query.limit);
  if (!isNumber(radius) || Number(radius) <= 0 || Number(radius) > 2000) {
    return badRequest(res, 'radius_meters must be a number between 0 and 2000');
  }
  if (limit === null) {
    return badRequest(res, 'limit must be an integer between 1 and 25');
  }
  try {
    const data = await connection.query(`
      SELECT
          s.stop_id,
          s.stop_name,
          ROUND(ST_Distance(p.gis_point::geography, s.geog)) AS distance_meters,
          STRING_AGG(DISTINCT r.short_name, ', ') AS routes,
          MIN(r.route_type) AS route_type
      FROM properties AS p
      JOIN septa_stops AS s
          ON s.geog IS NOT NULL
          AND ST_DWithin(p.gis_point::geography, s.geog, $2)
      LEFT JOIN stop_routes AS sr
          ON sr.stop_id = s.stop_id
      LEFT JOIN septa_transit_routes AS r
          ON r.route_id = sr.route_id
      WHERE p.parcel_number = $1
        AND p.gis_point IS NOT NULL
      GROUP BY s.stop_id, s.stop_name, p.gis_point, s.geog
      ORDER BY distance_meters, s.stop_name
      LIMIT $3
    `, [req.params.parcel_number, Number(radius), limit]);
    res.json(data.rows);
  } catch (err) {
    dbError(res, err);
  }
}

// Parcel numbers are 9-digit strings. Older links may drop the leading zero (33185300), so pad
// all-digit values shorter than 9 digits.
function normalizeParcel(value) {
  const s = String(value ?? '').trim();
  return /^\d{1,8}$/.test(s) ? s.padStart(9, '0') : s;
}

/*****************************************************************************
 * Route 15 (Q11, complex) - compare two properties
 * Endpoint:   GET /compare_properties?parcel_a=886760975&parcel_b=033185300
 * Params:     parcel_a, parcel_b: both required and different (8-digit values are padded to 9 digits)
 * Answers:    Two rows (side A and side B) with basic facts, violation record (total, open, average resolution
 *             time vs the city), incidents within 1 km with the top offense, stops within 500 m and the nearest
 *             stop. Each row also says More/Fewer/Same relative to the other property.
 * Tables:     properties, violations (LEFT JOIN on the padded account number), incidents and septa_stops
 *             (ST_DWithin), stop_routes (nearest stop must have a route). Seven CTEs, FILTER aggregates,
 *             ARRAY_AGG(... ORDER BY ...)[1], a LATERAL nearest-neighbour search (<-> on the GiST index) and a
 *             self-join of the combined rows. Commented copy: queries/q11_compare_properties.sql.
 * Optimized:  Indexes perf_incidents_geog_gist and perf_violations_opa_status: 1.06 s -> 0.56 s.
 * Returns:    200 two rows | 400 | 404 if one property is missing | 500
 ****************************************************************************/
const compare_properties = async function(req, res) {
  const parcelA = normalizeParcel(queryString(req.query.parcel_a));
  const parcelB = normalizeParcel(queryString(req.query.parcel_b));
  if (!parcelA || !parcelB) {
    return badRequest(res, 'parcel_a and parcel_b are both required (one value each)');
  }
  if (parcelA === parcelB) {
    return badRequest(res, 'parcel_a and parcel_b must be two different properties');
  }
  try {
    const data = await connection.query(`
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
      ORDER BY c.side
    `, [parcelA, parcelB]);
    if (data.rows.length < 2) {
      return res.status(404).json({ error: 'One or both properties were not found' });
    }
    res.json(data.rows);
  } catch (err) {
    dbError(res, err);
  }
}

module.exports = {
  normalizeParcel,
  connection,
  property,
  properties,
  property_violations,
  incident_categories,
  resolution_time,
  nearby_incidents,
  high_violation_properties,
  stop_routes,
  high_violation_routes,
  open_violations,
  search_properties,
  search_stops,
  nearby_stops,
  compare_properties,
}
