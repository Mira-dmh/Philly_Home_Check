const { Pool, types } = require('pg');
const config = require('./config');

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
const paginate = (sql, params, query) => {
  const page = parseInt(query.page, 10);
  if (!page || page < 1) return { sql, params };
  const pageSize = parseInt(query.page_size, 10) > 0 ? parseInt(query.page_size, 10) : 10;
  const n = params.length;
  return {
    sql: `${sql}\nLIMIT $${n + 1} OFFSET $${n + 2}`,
    params: [...params, pageSize, (page - 1) * pageSize],
  };
};

const dbError = (res, err) => {
  console.log(err);
  res.status(500).json({ error: 'Database error' });
};

const isNumber = (v) => v !== '' && v !== null && v !== undefined && !Number.isNaN(Number(v));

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
const pageRows = (rows, query) => {
  const page = parseInt(query.page, 10);
  if (!page || page < 1) return rows;
  const pageSize = parseInt(query.page_size, 10) > 0 ? parseInt(query.page_size, 10) : 10;
  return rows.slice((page - 1) * pageSize, page * pageSize);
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

// Route 1 (Q1): GET /property/:parcel_number
// Basic information about one property by its OPA parcel number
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

// Route 2 (Q2): GET /properties?zip_code=19104&min_value=150000&max_value=700000[&page=1&page_size=10]
// Residential properties in a ZIP code within a market value range, most expensive first
const properties = async function(req, res) {
  const zipCode = req.query.zip_code ?? '19104';
  const minValue = req.query.min_value ?? 150000;
  const maxValue = req.query.max_value ?? 700000;
  if (!isNumber(minValue) || !isNumber(maxValue)) {
    return res.status(400).json({ error: 'min_value and max_value must be numbers' });
  }

  try {
    const { sql, params } = paginate(`
      SELECT ${await getPropertyProjection()}
      FROM properties
      WHERE zip_code = $1
        AND market_value BETWEEN $2 AND $3
      ORDER BY market_value DESC NULLS LAST, parcel_number`, [zipCode, minValue, maxValue], req.query);

    const data = await connection.query(sql, params);
    res.json(data.rows);
  } catch (err) {
    dbError(res, err);
  }
}

// Route 3 (Q3): GET /property_violations/:opa_account_num
// Number of violations in each category for one property, most frequent first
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

// Route 4 (Q4): GET /incident_categories[?start_date=2026-01-01]
// Number of incidents per offense category per year, starting from start_date
const incident_categories = async function(req, res) {
  const startDate = req.query.start_date ?? '2026-01-01';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    return res.status(400).json({ error: 'start_date must be YYYY-MM-DD' });
  }
  try {
    const data = await connection.query(`
      SELECT EXTRACT(YEAR FROM incident_date)::INTEGER AS year,
             offense_category,
             COUNT(*) AS incident_count
      FROM incidents
      WHERE incident_date >= $1::DATE
      GROUP BY 1, 2
      ORDER BY year DESC, incident_count DESC
    `, [startDate]);
    res.json(data.rows);
  } catch (err) {
    dbError(res, err);
  }
}

// Route 5 (Q5, complex): GET /resolution_time/:opa_account_num
// Property-level average resolution time per category compared with the citywide average.
// The property's own violations are read through the opa_account_num index, and the citywide average
// is computed only for the categories this property has (index-only scan on perf_violations_resolved_cover),
// instead of materializing every resolved violation in a CTE first. Same result, ~2.5x faster.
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

// Route 6 (Q6, complex): GET /nearby_incidents/:parcel_number[?radius_meters=1000]
// Incidents within 1 km (default) of a property, counted and ranked by offense category
const nearby_incidents = async function(req, res) {
  const radius = req.query.radius_meters ?? 1000;
  if (!isNumber(radius) || Number(radius) <= 0 || Number(radius) > 5000) {
    return res.status(400).json({ error: 'radius_meters must be a number between 0 and 5000' });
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

// Route 7 (Q7, complex): GET /high_violation_properties[?page=1&page_size=10]
// Properties with above-average violation counts that have a SEPTA stop within 500 m.
// Reads mv_property_violation_stats (per-property violation count, stops within 500 m and nearest
// stop, precomputed by perf/materialized_views.sql). parcel_number breaks ties so the order is stable.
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

  try {
    const rows = await cachedRows('q7', sql, Q7_LEGACY_SQL);
    res.json(pageRows(rows, req.query));
  } catch (err) {
    dbError(res, err);
  }
}

// Route 8 (Q8): GET /stop_routes/:stop_id
// All SEPTA routes serving one stop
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

// Route 9 (Q9, complex): GET /high_violation_routes[?page=1&page_size=10]
// SEPTA routes serving stops within 750 m of top-10% violation properties, ranked.
// Reads mv_route_high_violation_stats (one row per route, precomputed by perf/materialized_views.sql);
// only the DENSE_RANK runs per request.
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

  try {
    const rows = await cachedRows('q9', sql, Q9_LEGACY_SQL);
    res.json(pageRows(rows, req.query));
  } catch (err) {
    dbError(res, err);
  }
}

// Route 10 (Q10, complex): GET /open_violations?address=912 S 58TH ST
// Open violations at a property (looked up by address), grouped by category, with the oldest one's age
const open_violations = async function(req, res) {
  const address = req.query.address;
  if (!address || !address.trim()) {
    return res.status(400).json({ error: 'address query parameter is required' });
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

// Auxiliary route A1: GET /search_properties?address=58th st[&limit=10]
// Address autocomplete. Case-insensitive "contains" match on address_normalized; addresses that
// start with the search text are listed first. Condo buildings have many parcels with the same
// address, so results are grouped by address + ZIP and parcel_count says how many parcels share it.
const search_properties = async function(req, res) {
  const address = (req.query.address ?? '').trim();
  const limit = parseLimit(req.query.limit);
  if (address.length < 2) {
    return res.status(400).json({ error: 'address must contain at least 2 characters' });
  }
  if (limit === null) {
    return res.status(400).json({ error: 'limit must be an integer between 1 and 25' });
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

// Auxiliary route A2: GET /search_stops?name=30th st[&limit=10]
// SEPTA stop autocomplete. Case-insensitive "contains" match on stop_name; names that start with
// the search text are listed first. Only stops served by at least one route are returned (this skips
// station entrances/elevators that have no routes). Each stop lists the routes that serve it, so stops
// with the same name (e.g. the two directions of a street corner) can be told apart.
const search_stops = async function(req, res) {
  const name = (req.query.name ?? '').trim();
  const limit = parseLimit(req.query.limit);
  if (name.length < 2) {
    return res.status(400).json({ error: 'name must contain at least 2 characters' });
  }
  if (limit === null) {
    return res.status(400).json({ error: 'limit must be an integer between 1 and 25' });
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

// Auxiliary route A3: GET /nearby_stops/:parcel_number[?radius_meters=500&limit=10]
// SEPTA stops within radius_meters (default 500, at most 2000) of one property, nearest first,
// with the routes serving each stop. Used for "Transit stops near this home".
const nearby_stops = async function(req, res) {
  const radius = req.query.radius_meters ?? 500;
  const limit = parseLimit(req.query.limit);
  if (!isNumber(radius) || Number(radius) <= 0 || Number(radius) > 2000) {
    return res.status(400).json({ error: 'radius_meters must be a number between 0 and 2000' });
  }
  if (limit === null) {
    return res.status(400).json({ error: 'limit must be an integer between 1 and 25' });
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

// Route 15 (Q11, complex): GET /compare_properties?parcel_a=886760975&parcel_b=033185300
// Compares two properties side by side: basic facts, code-violation record (with the citywide
// average resolution time), crime incidents within 1 km, and SEPTA stops within 500 m.
// Returns two rows (side 'A' = parcel_a, side 'B' = parcel_b); each row also compares itself
// with the other property. The raw SQL with comments is in queries/q11_compare_properties.sql.
const compare_properties = async function(req, res) {
  const parcelA = normalizeParcel(req.query.parcel_a);
  const parcelB = normalizeParcel(req.query.parcel_b);
  if (!parcelA || !parcelB) {
    return res.status(400).json({ error: 'parcel_a and parcel_b are both required' });
  }
  if (parcelA === parcelB) {
    return res.status(400).json({ error: 'parcel_a and parcel_b must be two different properties' });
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
