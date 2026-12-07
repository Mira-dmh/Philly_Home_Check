-- Reference copy of the SEPTA reload that was run on the live RDS database on Dec 7, 2026 (about 11:35 ET).
-- It fixes the first import (194 stop ids cut to 50 characters, 1,202 stop_routes rows lost). Do not run it again
-- unless the three SEPTA tables have to be rebuilt: it empties them. A dry run is `-v finish=ROLLBACK`.
-- Then recreate the two materialized views: node perf/run_sql.js perf/materialized_views.sql --confirm
-- Run from the folder that contains septa_cleaned/ (the output of data_processing/clean_septa.py):
--   psql "host=<RDS host> port=5432 dbname=philly_homecheck user=<user> sslmode=require" -v ON_ERROR_STOP=1 -v finish=COMMIT -f reload_septa.sql
--
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '30s';
SET LOCAL statement_timeout = '10min';

-- Snapshot of what is there now, to prove afterwards that nothing else changed.
CREATE TEMP TABLE old_stops  ON COMMIT DROP AS SELECT stop_id, stop_name, geog::text AS g FROM septa_stops;
CREATE TEMP TABLE old_routes ON COMMIT DROP AS SELECT route_id, short_name, long_name, route_type FROM septa_transit_routes;
CREATE TEMP TABLE old_pairs  ON COMMIT DROP AS SELECT stop_id, route_id FROM stop_routes;

-- 1. The two materialized views are the only objects that depend on these columns (checked in pg_depend).
DROP MATERIALIZED VIEW mv_route_high_violation_stats;
DROP MATERIALIZED VIEW mv_property_violation_stats;

-- 2. varchar(50) -> text for the four id columns (the foreign keys are re-added below).
ALTER TABLE stop_routes DROP CONSTRAINT fk_stop_routes_stop, DROP CONSTRAINT fk_stop_routes_route;
ALTER TABLE septa_stops          ALTER COLUMN stop_id  TYPE text;
ALTER TABLE septa_transit_routes ALTER COLUMN route_id TYPE text;
ALTER TABLE stop_routes          ALTER COLUMN stop_id  TYPE text, ALTER COLUMN route_id TYPE text;

-- 3. Reload, strictly one table after the other (the first load ran stops and pairs at the same time).
TRUNCATE stop_routes, septa_stops, septa_transit_routes;
\copy septa_transit_routes (route_id, short_name, long_name, route_type) FROM 'septa_cleaned/transit_routes.csv' WITH (FORMAT csv, HEADER true)
\copy septa_stops (stop_id, stop_name, geog) FROM 'septa_cleaned/septa_stops_without_srid.csv' WITH (FORMAT csv, HEADER true)
\copy stop_routes (stop_id, route_id) FROM 'septa_cleaned/stop_routes.csv' WITH (FORMAT csv, HEADER true)

-- 4. Foreign keys back (they validate every pair against the loaded stops and routes).
ALTER TABLE stop_routes ADD CONSTRAINT fk_stop_routes_route FOREIGN KEY (route_id) REFERENCES septa_transit_routes(route_id);
ALTER TABLE stop_routes ADD CONSTRAINT fk_stop_routes_stop  FOREIGN KEY (stop_id)  REFERENCES septa_stops(stop_id);

-- 5. Assertions: any failure raises an error, psql stops (ON_ERROR_STOP) and nothing is committed.
DO $$
DECLARE n bigint; m bigint; ok boolean;
BEGIN
  SELECT count(*) INTO n FROM septa_transit_routes; IF n <> 178   THEN RAISE EXCEPTION 'routes % <> 178', n; END IF;
  SELECT count(*) INTO n FROM septa_stops;          IF n <> 14278 THEN RAISE EXCEPTION 'stops % <> 14278', n; END IF;
  SELECT count(*) INTO n FROM stop_routes;          IF n <> 20400 THEN RAISE EXCEPTION 'pairs % <> 20400', n; END IF;
  SELECT count(*) INTO n FROM septa_stops WHERE geog IS NULL; IF n <> 478 THEN RAISE EXCEPTION 'stops without geog % <> 478', n; END IF;
  -- no truncated ids: 194 ids longer than 50 characters, longest 79, and no 50-character id is a prefix of a longer one
  SELECT count(*), max(length(stop_id)) INTO n, m FROM septa_stops WHERE length(stop_id) > 50;
  IF n <> 194 OR m <> 79 THEN RAISE EXCEPTION 'long ids: count % (want 194), max % (want 79)', n, m; END IF;
  SELECT count(*) INTO n FROM septa_stops a JOIN septa_stops b ON length(b.stop_id) > 50 AND left(b.stop_id, 50) = a.stop_id WHERE length(a.stop_id) = 50;
  IF n <> 0 THEN RAISE EXCEPTION '% ids are truncated copies of longer ids', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema='public' AND data_type <> 'text'
     AND (table_name, column_name) IN (('septa_stops','stop_id'),('septa_transit_routes','route_id'),('stop_routes','stop_id'),('stop_routes','route_id'));
  IF n <> 0 THEN RAISE EXCEPTION 'an id column is not text'; END IF;
  -- routes unchanged
  SELECT count(*) INTO n FROM (SELECT * FROM old_routes EXCEPT SELECT route_id, short_name, long_name, route_type FROM septa_transit_routes) x;
  SELECT count(*) INTO m FROM (SELECT route_id, short_name, long_name, route_type FROM septa_transit_routes EXCEPT SELECT * FROM old_routes) x;
  IF n <> 0 OR m <> 0 THEN RAISE EXCEPTION 'routes changed (% / %)', n, m; END IF;
  -- stops whose old id is still an exact id (14,084 expected): identical name and geography, same md5
  SELECT count(*) INTO n FROM old_stops o JOIN septa_stops s USING (stop_id);
  IF n <> 14084 THEN RAISE EXCEPTION 'unchanged-id stops % <> 14084', n; END IF;
  SELECT count(*) INTO n FROM old_stops o JOIN septa_stops s USING (stop_id)
   WHERE o.stop_name IS DISTINCT FROM s.stop_name OR o.g IS DISTINCT FROM s.geog::text;
  IF n <> 0 THEN RAISE EXCEPTION '% pre-existing stops changed', n; END IF;
  SELECT (SELECT md5(string_agg(o.stop_id||'|'||coalesce(o.stop_name,'')||'|'||coalesce(o.g,''), E'\n' ORDER BY o.stop_id))
            FROM old_stops o WHERE o.stop_id IN (SELECT stop_id FROM septa_stops))
        = (SELECT md5(string_agg(s.stop_id||'|'||coalesce(s.stop_name,'')||'|'||coalesce(s.geog::text,''), E'\n' ORDER BY s.stop_id))
            FROM septa_stops s WHERE s.stop_id IN (SELECT stop_id FROM old_stops)) INTO ok;
  IF NOT ok THEN RAISE EXCEPTION 'md5 of the pre-existing stops differs'; END IF;
  -- the 154 stops that were stored under a cut id: each now has its full id, and the old row equals the first stop that mapped to it
  SELECT count(*) INTO n FROM old_stops o WHERE o.stop_id NOT IN (SELECT stop_id FROM septa_stops);
  IF n <> 154 THEN RAISE EXCEPTION 'cut-id stops % <> 154', n; END IF;
  SELECT count(*) INTO n FROM old_stops o WHERE o.stop_id NOT IN (SELECT stop_id FROM septa_stops)
     AND NOT EXISTS (SELECT 1 FROM septa_stops s WHERE length(s.stop_id) > 50 AND left(s.stop_id, 50) = o.stop_id
                       AND s.stop_name IS NOT DISTINCT FROM o.stop_name AND s.geog::text IS NOT DISTINCT FROM o.g);
  IF n <> 0 THEN RAISE EXCEPTION '% cut-id stops have no identical full-id row', n; END IF;
  -- pairs: every old pair is still there, 1,202 new ones
  SELECT count(*) INTO n FROM old_pairs o WHERE NOT EXISTS (SELECT 1 FROM stop_routes p WHERE p.stop_id = o.stop_id AND p.route_id = o.route_id);
  IF n <> 0 THEN RAISE EXCEPTION '% old pairs lost', n; END IF;
  SELECT (SELECT count(*) FROM stop_routes) - (SELECT count(*) FROM old_pairs) INTO n;
  IF n <> 1202 THEN RAISE EXCEPTION 'pairs gained % <> 1202', n; END IF;
  -- indexes and constraints
  SELECT count(*) INTO n FROM pg_indexes WHERE schemaname='public' AND indexname IN
     ('septa_stops_pkey','septa_transit_routes_pkey','stop_routes_pkey','septa_stops_geog_idx','stop_routes_route_idx');
  IF n <> 5 THEN RAISE EXCEPTION 'indexes found % <> 5', n; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conname IN ('fk_stop_routes_stop','fk_stop_routes_route') AND convalidated;
  IF n <> 2 THEN RAISE EXCEPTION 'foreign keys % <> 2', n; END IF;
  RAISE NOTICE 'all SEPTA assertions passed';
END $$;

:finish;
