# Philly HomeCheck query timing tools (`perf/`)

These tools address two requirements from the course mentor:

1. Show with execution times that **at least two queries took more than 15 seconds before optimization**.
2. Show that the queries got faster after optimization, with a before/after table and a bar chart that can go into the final report.

Which website feature each query powers is listed in the table below, and in the "API routes" section of `philly-homecheck-site/README.md`.

**Safety:**

- `time_queries.js` only runs `EXPLAIN ANALYZE` and `SELECT`, and sets `default_transaction_read_only = on` for the session. Postgres will reject a write even if the SQL is wrong.
- Database credentials are loaded from `philly-homecheck-site/server/config.json` through `server/config.js`, or from the `RDS_*` environment variables. **The password is never printed and never written to the result files.**
- The only files that change the database are `optimize.sql`, `materialized_views.sql`, `refresh_materialized_views.sql`, `rollback.sql`, and (once filled in) `drop_existing_for_baseline.sql`. They **do not run automatically**. When you use `run_sql.js`, you must pass `--confirm`. Get the team's approval before running any of them.

## Files

| File | Role | Changes the database? |
|---|---|---|
| `time_queries.js` | Runs `EXPLAIN (ANALYZE, BUFFERS)` on Q5, Q6, Q7, Q9, Q10, and Q11, N times each (default 3), and writes the plans, a CSV, and a Markdown summary | No, read-only |
| `queries_snapshot.js` | A snapshot of those SQL strings from `routes.js`. The timing script normally extracts SQL from your local `server/routes.js` so the measured queries match the website | — |
| `list_indexes.sql` | Lists existing indexes, spatial column types, table sizes, and when statistics were last updated | No, read-only |
| `optimize.sql` | Suggested new indexes (GiST and B-tree, all named `perf_*`) plus `ANALYZE` | **Yes**, needs approval |
| `rollback.sql` | Drops the `perf_*` indexes created by `optimize.sql` and the two materialized views (the website then falls back to the original SQL) | **Yes** |
| `drop_existing_for_baseline.sql` | A **template**, entirely commented out. Use it only if existing indexes already make the queries fast and you need to drop them temporarily to measure a true baseline | **Yes** (after you fill it in) |
| `materialized_views.sql` | Creates the two materialized views used by Q7 and Q9, `mv_property_violation_stats` and `mv_route_high_violation_stats`, with their indexes | **Yes** |
| `refresh_materialized_views.sql` | Refreshes those two views after any data re-import (`CONCURRENTLY`, so the website stays available during the refresh) | **Yes** |
| `run_sql.js` | Runs the `.sql` files above when `psql` is not installed; it accepts only those files | Depends on the file |
| `make_report.py` | Reads a before run and an after run and writes `report.md`, `report.csv`, and `chart.png` | No |

## Queries and parameters

The parameters match the requests the frontend actually sends:

| Case | Route | Website feature | Parameters | Why this case |
|---|---|---|---|---|
| Q5_resolution_time | `/resolution_time/:opa` | Property report → Violations → "How fast problems were resolved" | `033185300` | Site example home 912 S 58TH ST; the client pads the parcel number to 9 digits |
| Q6_nearby_incidents_1km | `/nearby_incidents/:parcel` | Property report → "Crime nearby" (default 1 km) | `033185300`, 1000 | Default radius |
| Q6_nearby_incidents_2km | same | same (2 km button) | `033185300`, 2000 | Largest radius offered in the UI |
| Q7_high_violation_properties | `/high_violation_properties` | Violations page → "Properties with many violations close to transit" | none | Citywide scan; about 20 s on the website before optimization |
| Q9_high_violation_routes | `/high_violation_routes` | Transit page → "Routes that pass the most problem properties" | none | Citywide scan; about 20 s on the website before optimization |
| Q10_open_violations | `/open_violations?address=` | Violations page → "Open violations at an address" | `5400 LINDBERGH BLVD` | Address with 68 open violations, so the result is not empty |
| Q11_compare_properties | `/compare_properties` | Compare page | `886760975`, `033185300` | Example pair from the site README |

The website caches Q7 and Q9 results in memory for 10 minutes, but this script talks to the database directly and **does not use that cache**, so the measured times are for the SQL itself.

## Results (Dec 2 2026, already run)

All timings were taken on the data after the leading-zero parcel fix. Each query was run 5 times; the number is the median `EXPLAIN ANALYZE` Execution Time.

| Query | Website feature | before_v2 | Indexes only (`after_indexes`) | after (indexes + rewrite / materialized views) | Speedup |
|---|---|---|---|---|---|
| Q5 | Property report → resolution time | 0.84 s | 1.07 s | 0.37 s | 2.3× |
| Q6 1 km | Property report → crime nearby | 0.15 s | 0.01 s | 0.01 s | 17× |
| Q6 2 km | same (2 km) | 0.15 s | 0.04 s | 0.03 s | 4.5× |
| Q7 | Violations page → high-violation properties near transit | **20.31 s** | 15.97 s | 0.23 s | 87× |
| Q9 | Transit page → routes that pass the most problem properties | **23.52 s** | 23.57 s | 0.0002 s | > 1000× |
| Q10 | Open violations at an address | 0.50 s | 0.0008 s | 0.0002 s | > 1000× |
| Q11 | Compare page | 1.06 s | 0.50 s | 0.56 s | 1.9× |

Directories: `results/before_v2/`, `results/after_indexes/`, `results/after/`. The comparison report and chart are in `results/report_before_v2_vs_after/` (generated with `make_report.py --before before_v2 --after after`).

What was done:

1. `optimize.sql`: `perf_incidents_geog_gist` (GiST), `perf_incidents_dispatch` (B-tree on `incidents.dispatch_date_time`, added Dec 7 for Q4's date-range filter and created on the live database the same day. Live RDS EXPLAIN ANALYZE medians of 5 after the index: Q4 one day (2026-03-08) 0.61 ms (bitmap index scan), January 2026 14.1 ms (bitmap index scan), default start_date=2026-01-01 with no end 128.5 ms (sequential scan, almost every row). Those three calls were 11.2 / 22.0 / 129.7 ms on the same sargable SQL before the index, and 67.6 / 77.4 / 185.8 ms with the earlier per-row local-date filter), `perf_violations_opa_status`, `perf_properties_address_upper` (expression index on `UPPER(TRIM(address_normalized))`), `perf_violations_resolved_cover`, `perf_properties_zip_value`, and `pg_trgm` plus `perf_properties_address_trgm` (for address autocomplete `ILIKE '%…%'`), then `ANALYZE`.
2. Indexes alone were not enough for Q7 (still 16 s) or Q9 (still 23.6 s). The time was spent aggregating 730,000 violations (work_mem overflowed to disk), running about 48,000 PostGIS radius lookups, and externally sorting 1.4 million rows. Indexes do not fix that.
3. So Q7 and Q9 now read materialized views (`materialized_views.sql`): violations are pre-aggregated by `opa_account_num` before the join, and a `LATERAL` lookup finds stops within 500 m for each property (avoiding the 1.4 million-row sort). The results match the original SQL (Q7 also ties on `parcel_number`, so the order matches; Q9 matched all 138 rows at that time). Building the views takes about 55 s. After the SEPTA reload of Dec 7, 2026 (see below) Q9 has 142 rows: the four routes 124, 129, 130 and 133 now appear because their stop–route pairs are back; the other 138 rows and the top 10 are unchanged. `mv_property_violation_stats` still has 142,821 rows, but `nearby_stop_count` is higher for 705 properties (the 40 recovered stops). If a view is missing, the server falls back to the original SQL. The 10-minute application cache is unchanged.
4. Q5 was rewritten: this property's violations use the `opa_account_num` index, and the citywide average is computed only for the categories this property has (an index-only scan of the covering index). The result matches the original row for row.

**After any data re-import**, always run:

```bash
node perf/run_sql.js perf/refresh_materialized_views.sql --confirm
```

## One-time setup

From the repository root:

```bash
cd /path/to/Philly_Home_Check
# confirm routes.js is up to date (git pull if you work from a clone)
ls philly-homecheck-site/server/config.json   # must exist; same file used to run the API locally
(cd philly-homecheck-site/server && npm install)   # the scripts reuse the server's `pg` package
node perf/time_queries.js --dry-run        # prints SQL and parameters; does not connect
```

- If dry-run prints `[routes.js (= snapshot)]` after each query, the script is using the SQL from your local `routes.js`, and it matches the snapshot.
- If it prints `CHANGED since snapshot`, a teammate changed the SQL. That does not stop the run; the script measures the current version.
- On a connection timeout (`ETIMEDOUT`), add your current IP to the RDS security group, the same way you do when running the API locally. See step 3 of `philly-homecheck-site/README.md`.

## Steps

### 1) Inspect existing indexes (read-only)

```bash
node perf/run_sql.js perf/list_indexes.sql
# or with psql: psql "host=<RDS host> port=5432 dbname=philly_homecheck user=<user> sslmode=require" -f perf/list_indexes.sql
```

Note these items:

- Whether `septa_stops.geog` and `incidents.geog` already have a GiST index.
- Whether `violations.opa_account_num` is indexed.
- Whether `properties.parcel_number` is the primary key.
- Whether `gis_point` is geometry or geography.

Then, following the comments in `optimize.sql`, **delete any `CREATE INDEX` statements for indexes that already exist**, so you do not build them twice.

### 2) Run the before timings

```bash
node perf/time_queries.js --label before
# a subset: --only Q7,Q9; more runs: --runs 5; also time a plain fetch without EXPLAIN: --plain
```

Results are written to `perf/results/before/`:

- `summary.md`: summary table.
- `summary.csv`
- `Q7_high_violation_properties.txt` and the other plan files: the full plan from each run.
- `indexes.txt`: the indexes that existed during the run, as evidence.
- `meta.json`

`summary.md` has a **"> 15 s"** column. From the website, Q7 and Q9 took about 20 seconds, so they should show yes.

> **If no query exceeds 15 seconds**, existing indexes are usually already making the queries fast. To measure a true "before optimization" baseline you would need to drop those indexes temporarily:
>
> 1. Fill in `drop_existing_for_baseline.sql` from the output of step 1.
> 2. Run PART 1 (drop).
> 3. Re-run `--label before`.
> 4. Immediately run PART 2 (restore).
>
> Do not drop indexes that belong to a primary key or unique constraint. The website will be slower while the indexes are gone, so restore them promptly. This step also needs the team's approval.

The numbers in the report already use `results/before_v2/` (see "Notes and limits" below). You only need to re-run a before timing if you are measuring a new baseline.

### 3) Run `optimize.sql` (needs approval)

```bash
node perf/run_sql.js perf/optimize.sql --dry-run    # print the statements first
node perf/run_sql.js perf/optimize.sql --confirm    # run them after approval (or psql -f perf/optimize.sql)
```

Each statement prints how long it took. Building an index blocks writes on that table, but the website is read-only, so it is not affected.

To create the materialized views used by Q7 and Q9 (also needs approval):

```bash
node perf/run_sql.js perf/materialized_views.sql --confirm
```

### 4) Run the after timings

```bash
node perf/time_queries.js --label after
```

### 5) Generate the comparison report

```bash
pip install matplotlib          # once; without it the script writes chart.svg instead
python3 perf/make_report.py      # compares results/before and results/after by default
# custom labels: python3 perf/make_report.py --before before_v2 --after after --out perf/results/report
```

Output goes to `perf/results/report_before_vs_after/` (or the `--out` directory):

- `report.md`: a table of before, after, speedup, percent reduction, and whether the query exceeded 15 seconds before optimization.
- `report.csv`
- `chart.png`: a bar chart with a 15-second reference line.

### To undo the optimizations

```bash
node perf/run_sql.js perf/rollback.sql --confirm
```

## Screenshot suggestions for the final report

1. **Terminal screenshot:** capture the summary table printed when `node perf/time_queries.js --label before` finishes. The image should show the `Execution time` and `> 15 s` columns, and the command itself.
2. **Plan screenshot:** open `perf/results/before/Q7_high_violation_properties.txt` (or `results/before_v2/` for the numbers used in the report). Capture the last lines of `run 1` (`Planning Time`, `Execution Time: …… ms`) and a stretch that shows a Seq Scan or Hash Join, to explain where the time went. Take the same screenshot for Q9.
3. **After comparison:** capture `Execution Time` from the matching file under the after directory. If you can see `Index Scan using perf_...`, that shows the new index was used. For Q7 and Q9, the after plans should read the materialized views.
4. **Chart:** insert `chart.png` into the report; the table in `report.md` can be copied into Word or Google Docs.
5. **Feature mapping:** include a "Query → page → user action" table (the API routes table in `philly-homecheck-site/README.md` can be reused). You can also screenshot the "takes about 20 seconds" notice on the Violations and Transit pages when the materialized views are not present.
6. **Do not show** `config.json`, an RDS username or password in the terminal, or the AWS console. The scripts only print the database name and host.

## Notes and limits

- `EXPLAIN ANALYZE` `Execution Time` is the server-side execution time and does not include sending the result back to the client. `--plain` also times "run the query and fetch every row," which is closer to what the website feels like.
- The first run is usually the slowest because caches are cold, so the summary table reports `1st run`, `min`, and `median`. Use the median in the report and say how many runs you took.
- Q7 and Q9 spend most of their time aggregating about 730,000 violations; indexes alone cannot bring that down very far. That is why they now read the materialized views created by `materialized_views.sql`. `optimize.sql` still contains a commented Option B with a different, unused view name; ignore it. The views the app uses are `mv_property_violation_stats` and `mv_route_high_violation_stats`.
- The leading-zero parcel issue was fixed on Nov 18 (55,396 parcels padded to 9 digits). `results/before/` was measured before that fix (Q7 20.38 s, Q9 22.92 s). `results/before_v2/` is the baseline retaken on the same data after the fix; use before_v2 vs after in the report.
- `queries_snapshot.js` stores the **pre-optimization** SQL, so a dry-run of Q5, Q7, and Q9 currently prints `CHANGED since snapshot`. That is expected.
- `results/` contains no secrets and may be committed as report evidence; add it to `.gitignore` if you prefer not to.

## SEPTA reload on the live database (Dec 7, 2026)

The first import had cut 194 long stop ids to 50 characters (40 stops merged) and lost 1,202 `stop_routes` rows. The
three SEPTA tables were reloaded in one transaction (`philly-homecheck-site/server/sql/reload_septa.sql`: id columns to
`text`, `TRUNCATE`, load routes, stops, pairs, foreign keys, assertions), which needs the two materialized views to be
dropped first, so the views were recreated with `materialized_views.sql` straight afterwards (about 57 s with no views).
After: 14,278 stops, 178 routes, 20,400 pairs; the GiST index `septa_stops_geog_idx` and `stop_routes_route_idx` are
unchanged. Live EXPLAIN ANALYZE medians of 5 (`results/after_septa_reload/`): Q7 171.4 ms, Q9 0.249 ms, Q11 about 0.59 s.
