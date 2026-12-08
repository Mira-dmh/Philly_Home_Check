-- Optional baseline template. All statements are disabled.
-- Save the original index definitions before dropping anything.
-- Use separate files for dropping and restoring indexes.
-- Keep indexes that enforce primary key or unique constraints.

-- Drop selected indexes.
-- DROP INDEX IF EXISTS public.<existing_spatial_index_on_septa_stops_geog>;
-- DROP INDEX IF EXISTS public.<existing_index_on_violations_opa_account_num>;
-- DROP INDEX IF EXISTS public.<other_existing_non_constraint_index>;

-- Restore the original definitions after timing.
-- CREATE INDEX <existing_spatial_index_on_septa_stops_geog> ON public.septa_stops USING gist (geog);
-- CREATE INDEX <existing_index_on_violations_opa_account_num> ON public.violations USING btree (opa_account_num);
-- <paste other indexdef here>;
-- ANALYZE septa_stops;
-- ANALYZE violations;
