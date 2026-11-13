\set ON_ERROR_STOP on

-- Execute only after the bulk import.  This avoids maintaining indexes for
-- every row while loading and makes the resulting query plans reproducible.
CREATE INDEX properties_location_search_idx
    ON properties USING GIN (location gin_trgm_ops);
CREATE INDEX properties_zip_idx ON properties(zip_code);
CREATE INDEX properties_residential_idx ON properties(is_residential);
CREATE INDEX properties_geom_idx ON properties USING GIST(geom);

CREATE INDEX violations_opa_account_idx ON violations(opa_account_num);
CREATE INDEX violations_property_parcel_idx ON violations(property_parcel_number);
CREATE INDEX violations_date_idx ON violations(violation_date);
CREATE INDEX violations_category_idx ON violations(violation_category);
CREATE INDEX violations_geom_idx ON violations USING GIST(geom);

CREATE INDEX incidents_date_idx ON incidents(incident_date);
CREATE INDEX incidents_offense_category_idx ON incidents(offense_category);
CREATE INDEX incidents_hour_idx ON incidents(hour);
CREATE INDEX incidents_geog_idx ON incidents USING GIST(geog);

CREATE INDEX septa_stops_geom_idx ON septa_stops USING GIST(geom);
CREATE INDEX stop_routes_route_idx ON stop_routes(route_id, feed);

ANALYZE;
