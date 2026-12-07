const { pgTable, varchar, text, integer, numeric, timestamp } = require('drizzle-orm/pg-core');

// Drizzle schema for the philly_homecheck database. It only describes the existing tables so Drizzle
// can build queries for us; it does not create or modify anything in the database.
// Field names match the column names so the ORM routes return the same JSON as routes.js.
// The PostGIS geography columns (properties.gis_point, incidents.geog, septa_stops.geog) are omitted
// because the spatial queries are written in SQL in routes.js.
const properties = pgTable('properties', {
  parcel_number: varchar().notNull(),
  address_normalized: text(),
  zip_code: varchar(),
  census_tract: varchar(),
  market_value: numeric(),
  category_code_description: text(),
  number_of_bedrooms: integer(),
  number_of_bathrooms: numeric(),
  year_built: integer(),
  total_area: numeric(),
});

const violations = pgTable('violations', {
  violationnumber: varchar().notNull(),
  address: varchar(),
  violationdate: timestamp({ withTimezone: true }),
  violationresolutiondate: timestamp({ withTimezone: true }),
  violationstatus: varchar(),
  opa_account_num: varchar(),
  category: varchar(),
});

const incidents = pgTable('incidents', {
  incident_id: varchar().notNull(),
  // UTC. The local date, time and hour are derived from it (view incidents_local in sql/schema.sql),
  // not stored: the live database still has those three columns, but no route reads them.
  dispatch_date_time: timestamp(),
  offense_category: text(),
});

const septa_stops = pgTable('septa_stops', {
  stop_id: varchar().notNull(),
  stop_name: text(),
});

const septa_transit_routes = pgTable('septa_transit_routes', {
  route_id: varchar().notNull(),
  short_name: text(),
  long_name: text(),
  route_type: integer(),
});

const stop_routes = pgTable('stop_routes', {
  stop_id: varchar().notNull(),
  route_id: varchar().notNull(),
});

module.exports = { properties, violations, incidents, septa_stops, septa_transit_routes, stop_routes };
