const { Pool } = require('pg');
const { drizzle } = require('drizzle-orm/node-postgres');
const config = require('./config');
const { properties } = require('./schema');
const { and, between, eq, sql } = require('drizzle-orm');
const { queryString, isNumber, parsePagination } = require('./validation');

// Same database connection as routes.js, wrapped by Drizzle (https://orm.drizzle.team).
// The logger prints every SQL query Drizzle generates to the server terminal.
const pool = new Pool({
  host: config.rds_host,
  user: config.rds_user,
  password: config.rds_password,
  port: config.rds_port,
  database: config.rds_db,
  ssl: {
    rejectUnauthorized: false,
  },
});

const db = drizzle({
  client: pool,
  logger: {
    logQuery: (query, params) => console.log('[drizzle]', query, params),
  },
});

/**************
 * ORM ROUTES *
 **************/

// Route 11: GET /orm/properties
// Same as Route 2 (Q2, GET /properties), implemented with Drizzle instead of SQL, including optional pagination
const orm_properties = async function(req, res) {
  const rawZip = queryString(req.query.zip_code);   // undefined = absent, null = array/object
  const zipCode = rawZip === undefined ? '19104' : rawZip;
  const minValue = req.query.min_value ?? 150000;
  const maxValue = req.query.max_value ?? 700000;
  // Same validation as Route 2 (validation.js), so both routes answer 400 for the same bad input
  if (zipCode === null || zipCode.length > 10) {
    return res.status(400).json({ error: 'zip_code must be a single value of at most 10 characters' });
  }
  if (!isNumber(minValue) || !isNumber(maxValue)) {
    return res.status(400).json({ error: 'min_value and max_value must be numbers' });
  }
  if (Number(minValue) > Number(maxValue)) {
    return res.status(400).json({ error: 'min_value must be less than or equal to max_value' });
  }
  const paging = parsePagination(req.query);
  if (paging.error) return res.status(400).json({ error: paging.error });
  try {
    let query = db
      .select({
        parcel_number: properties.parcel_number,
        address_normalized: properties.address_normalized,
        // NUMERIC comes back from Postgres as a string; mapWith(Number) matches routes.js
        market_value: sql`${properties.market_value}`.mapWith(Number),
        number_of_bedrooms: properties.number_of_bedrooms,
        number_of_bathrooms: sql`${properties.number_of_bathrooms}`.mapWith(v => (v === null ? null : Number(v))),
      })
      .from(properties)
      .where(and(
        eq(properties.zip_code, zipCode),
        between(properties.market_value, String(minValue), String(maxValue)),
      ))
      .orderBy(sql`${properties.market_value} DESC NULLS LAST`, properties.parcel_number);

    if (paging.page) {
      query = query.limit(paging.pageSize).offset((paging.page - 1) * paging.pageSize);
    }

    const rows = await query;
    res.json(rows);
  } catch (err) {
    console.log(err);
    // A database error is a 500 (not an empty 200 that looks like "no properties"), same as routes.js
    res.status(500).json({ error: 'Database error' });
  }
};

module.exports = {
  pool,
  orm_properties,
}
