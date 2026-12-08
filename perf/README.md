# Query benchmarks

`time_queries.js` times Q5, Q6, Q7, Q9, Q10, and Q11 using `EXPLAIN ANALYZE` in a read-only PostgreSQL session. Each run saves query plans, an index inventory, and CSV and Markdown summaries under `results/<label>/`. Execution time measures database work directly and bypasses the API cache. Use `--plain` to also time fetching the results.

## Run a comparison

Install the server dependencies and configure the database connection as described in the [site README](../philly-homecheck-site/README.md). Run these commands from the repository root.

```sh
node perf/time_queries.js --dry-run
node perf/run_sql.js perf/list_indexes.sql
node perf/time_queries.js --label before --runs 5
```

`--only Q7,Q9` limits a run to those queries. Dry runs print SQL without connecting. The timing script prefers the SQL in `routes.js` and falls back to the saved snapshot if it cannot extract a query. Check the SQL source in the output before comparing runs.

After saving the baseline and reviewing existing indexes for duplicates, apply the optimizations to the benchmark database.

```sh
node perf/run_sql.js perf/optimize.sql --confirm
node perf/run_sql.js perf/materialized_views.sql --confirm
node perf/time_queries.js --label after --runs 5
python3 perf/make_report.py --before before --after after
```

Use `--dry-run` on the SQL runner to inspect changes before applying them. `drop_existing_for_baseline.sql` is an optional template for removing and restoring selected non-constraint indexes on a benchmark database that is already optimized. `rollback.sql` removes the indexes and views this workflow creates.

Refresh the views after importing new data. The route view depends on the property view, so refresh order matters.

```sh
node perf/run_sql.js perf/refresh_materialized_views.sql --confirm
```

## Saved results

- [December 2 comparison](results/report_before_v2_vs_after/report.md) compares the corrected baseline (`before_v2`) with the optimized run (`after`). Q7 went from 20.31 s to 234 ms and Q9 from 23.52 s to 0.2 ms.
- [Indexes-only run](results/after_indexes/summary.md) shows why Q7 and Q9 needed materialized views. They still took about 16 s and 24 s with indexes alone. The views precompute violation counts and nearby-stop lookups. The API also caches both ranked results for 10 minutes.
- [December 7 rerun](results/after_septa_reload/summary.md) records timings after the SEPTA reload restored missing stops and stop–route pairs.
