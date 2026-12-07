-- Philly HomeCheck: database schema (PostgreSQL 18 + PostGIS 3.6).
-- Reconstructed from the live RDS catalog (information_schema / pg_constraint / pg_indexes, Dec 5, 2026),
-- including the varchar lengths and numeric precisions, and then corrected in two places (Dec 7, 2026).
--   1. incidents stores only dispatch_date_time; incident_date, incident_time and hour are no longer columns
--      (they were derived from dispatch_date_time, which broke third normal form). The view incidents_local
--      returns them, computed with the same expression the old loader used (America/New_York).
--      The live RDS database was migrated to this definition on Dec 7, 2026 (the three columns were dropped and
--      the view created; a row-by-row md5 of the view equals the md5 of the dropped columns).
--   2. septa_stops.stop_id, septa_transit_routes.route_id and stop_routes.stop_id / route_id are TEXT. They
--      were varchar(50), which cut 194 stop IDs (up to 79 characters) to 50 characters (40 stops merged); the same
--      first import also lost 1,202 stop_routes rows (see load_data.sql). The live database was reloaded with
--      these text columns on Dec 7, 2026 (sql/reload_septa.sql): 14,278 stops, 178 routes, 20,400 pairs.
-- The API (routes.js) reads only dispatch_date_time, so it works with either version.
--
-- Run once on an empty database, then continue with load_data.sql:
--   psql "host=<RDS host> port=5432 dbname=philly_homecheck user=<user> sslmode=require" -f schema.sql
--
-- parcel_number, opa_account_num and zip_code are TEXT on purpose: parcel numbers are 9-digit strings
-- that start with 0 for many parcels, and reading them as numbers drops the zero (see README, "Parcel numbers").

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;   -- trigram index for address autocomplete (perf/optimize.sql)

CREATE TABLE properties (
    parcel_number             varchar(50) PRIMARY KEY,  -- 9-digit OPA parcel number
    address_normalized        text,                     -- upper-cased, whitespace-normalized address
    zip_code                  varchar(10),
    census_tract              varchar(20),
    market_value              numeric(15,2) CONSTRAINT chk_property_market_value CHECK (market_value >= 0),
    category_code_description text,
    number_of_bedrooms        integer CONSTRAINT chk_property_bedrooms CHECK (number_of_bedrooms >= 0),
    number_of_bathrooms       numeric(4,1) CONSTRAINT chk_property_bathrooms CHECK (number_of_bathrooms >= 0),
    year_built                integer CONSTRAINT chk_property_year CHECK (year_built >= 1600 AND year_built <= 2100),
    total_area                numeric(15,2) CONSTRAINT chk_property_total_area CHECK (total_area >= 0),
    gis_point                 geography(Point, 4326)
);

CREATE TABLE violations (
    violationnumber         varchar(50) PRIMARY KEY,
    address                 varchar(255),
    violationdate           timestamptz NOT NULL,
    violationresolutiondate timestamptz,
    violationstatus         varchar(50),
    opa_account_num         varchar(9),   -- logical link to properties.parcel_number; NOT a foreign key because
                                          -- about 1.1% of the IDs are not in the current OPA snapshot
    category                varchar(100) NOT NULL
);

-- Third normal form: every non-key column depends on incident_id alone. The local date, local time and hour
-- of an incident follow from dispatch_date_time, so they are not stored; see the view below.
CREATE TABLE incidents (
    incident_id        varchar(50) PRIMARY KEY,
    dispatch_date_time timestamp NOT NULL,   -- UTC
    offense_category   text,
    geog               geography(Point, 4326)
);

-- The derived values, computed on demand (same expression as Q4 in routes.js).
CREATE VIEW incidents_local AS
SELECT incident_id,
       offense_category,
       dispatch_date_time,
       (dispatch_date_time AT TIME ZONE 'UTC' AT TIME ZONE 'America/New_York')::date                AS incident_date,
       (dispatch_date_time AT TIME ZONE 'UTC' AT TIME ZONE 'America/New_York')::time                AS incident_time,
       EXTRACT(HOUR FROM dispatch_date_time AT TIME ZONE 'UTC' AT TIME ZONE 'America/New_York')::integer AS hour,
       geog
FROM incidents;

CREATE TABLE septa_stops (
    stop_id   text PRIMARY KEY,           -- GTFS ids such as bus_10; some are up to 79 characters
    stop_name text,
    geog      geography(Point, 4326)   -- NULL for stops without coordinates
);

CREATE TABLE septa_transit_routes (
    route_id   text PRIMARY KEY,
    short_name text,
    long_name  text,
    route_type integer                 -- GTFS route_type (0 trolley, 1 subway, 2 rail, 3 bus, 11 trackless trolley)
);

CREATE TABLE stop_routes (
    stop_id  text NOT NULL CONSTRAINT fk_stop_routes_stop  REFERENCES septa_stops (stop_id),
    route_id text NOT NULL CONSTRAINT fk_stop_routes_route REFERENCES septa_transit_routes (route_id),
    PRIMARY KEY (stop_id, route_id)
);

-- Spatial and join indexes that existed before the performance work.
-- The perf_* indexes (including perf_incidents_dispatch on incidents(dispatch_date_time), which serves the
-- date-range filter of Q4) and the materialized views are created by perf/optimize.sql and
-- perf/materialized_views.sql (run them after load_data.sql).
CREATE INDEX idx_properties_gis_point ON properties USING gist (gis_point);
CREATE INDEX septa_stops_geog_idx     ON septa_stops USING gist (geog);
CREATE INDEX stop_routes_route_idx    ON stop_routes (route_id);
