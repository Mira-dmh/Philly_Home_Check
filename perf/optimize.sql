-- Indexes for the benchmark queries and address autocomplete.

CREATE INDEX IF NOT EXISTS perf_incidents_geog_gist
    ON incidents USING GIST (geog);

CREATE INDEX IF NOT EXISTS perf_incidents_dispatch
    ON incidents (dispatch_date_time);

CREATE INDEX IF NOT EXISTS perf_violations_opa_status
    ON violations (opa_account_num, violationstatus);

CREATE INDEX IF NOT EXISTS perf_properties_address_upper
    ON properties ((UPPER(TRIM(address_normalized))));

CREATE INDEX IF NOT EXISTS perf_violations_resolved_cover
    ON violations (category)
    INCLUDE (opa_account_num, violationdate, violationresolutiondate)
    WHERE violationresolutiondate IS NOT NULL AND violationdate IS NOT NULL;

CREATE INDEX IF NOT EXISTS perf_properties_zip_value
    ON properties (zip_code, market_value DESC);

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS perf_properties_address_trgm
    ON properties USING GIN (address_normalized gin_trgm_ops);

ANALYZE properties;
ANALYZE violations;
ANALYZE incidents;
ANALYZE septa_stops;
ANALYZE stop_routes;
ANALYZE septa_transit_routes;
