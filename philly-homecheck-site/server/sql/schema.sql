-- Philly HomeCheck: database schema (PostgreSQL 18 + PostGIS 3.6).
-- Reconstructed from the live RDS catalog (information_schema / pg_constraint / pg_indexes, Dec 5, 2026),
-- so it matches the deployed database column for column.
--
-- Run once on an empty database, then continue with load_data.sql:
--   psql "host=<RDS host> port=5432 dbname=philly_homecheck user=<user> sslmode=require" -f schema.sql
--
-- parcel_number, opa_account_num and zip_code are TEXT on purpose: parcel numbers are 9-digit strings
-- that start with 0 for many parcels, and reading them as numbers drops the zero (see README, "Parcel numbers").

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;   -- trigram index for address autocomplete (perf/optimize.sql)

CREATE TABLE properties (
    parcel_number             varchar PRIMARY KEY,      -- 9-digit OPA parcel number
    address_normalized        text,                     -- upper-cased, whitespace-normalized address
    zip_code                  varchar,
    census_tract              varchar,
    market_value              numeric CONSTRAINT chk_property_market_value CHECK (market_value >= 0),
    category_code_description text,
    number_of_bedrooms        integer CONSTRAINT chk_property_bedrooms CHECK (number_of_bedrooms >= 0),
    number_of_bathrooms       numeric CONSTRAINT chk_property_bathrooms CHECK (number_of_bathrooms >= 0),
    year_built                integer CONSTRAINT chk_property_year CHECK (year_built >= 1600 AND year_built <= 2100),
    total_area                numeric CONSTRAINT chk_property_total_area CHECK (total_area >= 0),
    gis_point                 geography(Point, 4326)
);

CREATE TABLE violations (
    violationnumber         varchar PRIMARY KEY,
    address                 varchar,
    violationdate           timestamptz NOT NULL,
    violationresolutiondate timestamptz,
    violationstatus         varchar,
    opa_account_num         varchar,   -- logical link to properties.parcel_number; NOT a foreign key because
                                       -- about 1.1% of the IDs are not in the current OPA snapshot
    category                varchar NOT NULL
);

CREATE TABLE incidents (
    incident_id        varchar PRIMARY KEY,
    incident_date      date,           -- local (America/New_York) date
    incident_time      time,           -- local time
    dispatch_date_time timestamp,      -- UTC
    hour               integer CONSTRAINT chk_incident_hour CHECK (hour >= 0 AND hour <= 23),
    offense_category   text,
    geog               geography(Point, 4326)
);

CREATE TABLE septa_stops (
    stop_id   varchar PRIMARY KEY,
    stop_name text,
    geog      geography(Point, 4326)   -- NULL for stops without coordinates
);

CREATE TABLE septa_transit_routes (
    route_id   varchar PRIMARY KEY,
    short_name text,
    long_name  text,
    route_type integer                 -- GTFS route_type (0 trolley, 1 subway, 2 rail, 3 bus, 11 trackless trolley)
);

CREATE TABLE stop_routes (
    stop_id  varchar NOT NULL CONSTRAINT fk_stop_routes_stop  REFERENCES septa_stops (stop_id),
    route_id varchar NOT NULL CONSTRAINT fk_stop_routes_route REFERENCES septa_transit_routes (route_id),
    PRIMARY KEY (stop_id, route_id)
);

-- Spatial and join indexes that existed before the performance work.
-- The perf_* indexes and the materialized views are created by perf/optimize.sql and
-- perf/materialized_views.sql (run them after load_data.sql).
CREATE INDEX idx_properties_gis_point ON properties USING gist (gis_point);
CREATE INDEX septa_stops_geog_idx     ON septa_stops USING gist (geog);
CREATE INDEX stop_routes_route_idx    ON stop_routes (route_id);
