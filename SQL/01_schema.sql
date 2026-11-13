CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Property records
CREATE TABLE properties (
    parcel_number VARCHAR(9) PRIMARY KEY,
    location TEXT NOT NULL,
    address_normalized TEXT NOT NULL,
    owner_1 TEXT,
    owner_2 TEXT,
    zip_code VARCHAR(10),
    zoning TEXT,
    market_value NUMERIC(14, 2),
    building_code TEXT,
    building_code_description TEXT,
    category_code TEXT,
    category_code_description TEXT,
    census_tract TEXT,
    number_of_bathrooms INTEGER,
    number_of_bedrooms INTEGER,
    total_livable_area NUMERIC(12, 2),
    year_built INTEGER,
    building_age INTEGER,
    is_residential BOOLEAN,
    latitude NUMERIC(10, 7),
    longitude NUMERIC(10, 7),
    geom GEOGRAPHY(POINT, 4326)
);

-- 2. Property violation records
CREATE TABLE violations (
    violation_number VARCHAR(50) PRIMARY KEY,
    case_number VARCHAR(50),
    opa_account_num VARCHAR(9),
    property_parcel_number VARCHAR(9),
    violation_date DATE,
    case_create_date DATE,
    violation_resolution_date DATE,
    resolution_time_days INTEGER,
    violation_code VARCHAR(50),
    violation_code_title TEXT,
    violation_category TEXT,
    violation_status TEXT,
    case_status TEXT,
    address TEXT,
    zip_code VARCHAR(10),
    council_district VARCHAR(10),
    latitude NUMERIC(10, 7),
    longitude NUMERIC(10, 7),
    geom GEOGRAPHY(POINT, 4326),

    CONSTRAINT fk_violation_property
        FOREIGN KEY (property_parcel_number)
        REFERENCES properties(parcel_number),

    CONSTRAINT matched_parcel_must_equal_opa_account
        CHECK (
            property_parcel_number IS NULL
            OR property_parcel_number = opa_account_num
        )
);

-- 3. Cleaned police incident records
CREATE TABLE incidents (
    incident_id TEXT PRIMARY KEY,
    offense_category TEXT NOT NULL DEFAULT 'Unknown',
    incident_date DATE,
    incident_time TIME,
    dispatch_date_time TIMESTAMPTZ,
    hour INTEGER,
    latitude NUMERIC(10, 7) NOT NULL,
    longitude NUMERIC(10, 7) NOT NULL,
    geog GEOGRAPHY(POINT, 4326) NOT NULL,

    CONSTRAINT valid_incident_latitude
        CHECK (latitude BETWEEN -90 AND 90),

    CONSTRAINT valid_incident_longitude
        CHECK (longitude BETWEEN -180 AND 180)
);

-- 4. SEPTA stop records
CREATE TABLE septa_stops (
    stop_id TEXT PRIMARY KEY,
    stop_name TEXT NOT NULL,
    latitude NUMERIC(10, 7),
    longitude NUMERIC(10, 7),
    location_type INTEGER,
    feed TEXT,
    route_count INTEGER,
    geom GEOGRAPHY(POINT, 4326),

    CONSTRAINT valid_stop_coordinates
        CHECK (
            (latitude IS NULL AND longitude IS NULL)
            OR (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180)
        )
);

-- 5. Transit routes.  A route is stored once, even when it serves many stops.
CREATE TABLE septa_transit_routes (
    route_id TEXT NOT NULL,
    feed TEXT NOT NULL,
    route_short_name TEXT,
    route_long_name TEXT,
    route_type INTEGER,

    PRIMARY KEY (route_id, feed)
);

-- 6. Many-to-many relationship between stops and transit routes.
CREATE TABLE stop_routes (
    stop_id TEXT NOT NULL,
    route_id TEXT NOT NULL,
    feed TEXT NOT NULL,

    PRIMARY KEY (stop_id, route_id, feed),

    CONSTRAINT fk_stop_route_stop
        FOREIGN KEY (stop_id)
        REFERENCES septa_stops(stop_id)
        ON DELETE CASCADE,

    CONSTRAINT fk_stop_route_route
        FOREIGN KEY (route_id, feed)
        REFERENCES septa_transit_routes(route_id, feed)
        ON DELETE CASCADE
);
