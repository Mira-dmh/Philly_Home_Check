# Philly HomeCheck — Milestone 3

## Deliverables in this repository

`test/prepare_database_imports.py` performs reproducible data cleaning and entity resolution.  It standardizes OPA parcel IDs to nine digits, joins violations to properties only on a valid OPA ID, removes duplicate incidents, validates coordinates, and normalizes the SEPTA many-to-many relationship into `septa_transit_routes` and `stop_routes`.

| SQL file | Purpose |
| --- | --- |
| `SQL/01_schema.sql` | PostgreSQL/PostGIS schema in 3NF, constraints, and extensions |
| `SQL/02_load_data.sql` | Local CSV bulk load and spatial-value construction |
| `SQL/03_indexes.sql` | Search, join, date, and spatial indexes after bulk load |
| `SQL/04_milestone3_queries.sql` | The ten required queries |
| `SQL/05_guest_access_template.sql` | Template for read-only guest access; it contains no password |

## Query descriptions

1. **Property lookup.** Retrieves address, parcel, zoning, value, and construction year for a given OPA parcel.
2. **Residential search.** Lists residential properties within a chosen ZIP code and assessed-value range.
3. **Violation history.** Shows a selected property’s L&I violations, categories, status, and resolution time.
4. **Crime trend.** Counts reported incident categories by year since 2024.
5. **ZIP-level violation burden — complex.** Combines multiple aggregates and a citywide comparison to identify ZIP codes whose violations per property exceed the citywide rate.
6. **Nearby-crime profile — complex.** Uses a spatial join, aggregations, CTEs, and a window ranking to report crime categories within one kilometer of a selected property.
7. **Transit access to high-violation properties — complex.** Uses a property–violation aggregate, a scalar average comparison, and a spatial join to find above-average-violation properties near SEPTA stops.
8. **Routes at a stop.** Traverses the normalized stop–route relationship to display every route serving a selected stop.
9. **Routes near high-violation homes — complex.** Finds the top decile of properties by violation count, spatially joins them to nearby stops, then ranks transit routes by the high-violation properties they serve.
10. **Open coverage by violation category — complex.** Uses nested `NOT EXISTS` universal logic to return properties for which every recorded violation category still has an open violation.

Queries 5, 6, 7, 9, and 10 are the five complex queries.  For the two performance-required queries, record actual `EXPLAIN (ANALYZE, BUFFERS)` output before and after indexes in the final PDF; do not invent timing results.

## Database access for graders

Before submission, the instructor-facing document must include the active RDS endpoint, port `5432`, database name `philly_homecheck`, guest username, and a **separately shared** strong guest password.  Do not put a password in GitHub.  After the master connection works, choose a guest password locally, uncomment the `CREATE ROLE` line in `SQL/05_guest_access_template.sql`, execute it once, and give that read-only account to graders through the course-approved private channel.

## Reproducible runbook

```bash
# 1. Clean the local raw data (raw and cleaned CSVs are intentionally gitignored).
python3 test/prepare_database_imports.py

# 2. With DATABASE_URL set locally, create the schema.
psql "$DATABASE_URL" -f SQL/01_schema.sql

# 3. Bulk-load from the cleaned-data directory.
(cd data/cleaned && psql "$DATABASE_URL" -f ../../SQL/02_load_data.sql)

# 4. Add query indexes after the bulk load.
psql "$DATABASE_URL" -f SQL/03_indexes.sql

# 5. Inspect a complex-query plan and capture real timing for the report.
psql "$DATABASE_URL" -c "EXPLAIN (ANALYZE, BUFFERS) $(sed -n '34,61p' SQL/04_milestone3_queries.sql)"
```

Use a local, untracked environment variable for `DATABASE_URL`, for example:

```text
postgresql://philly_admin:YOUR_PASSWORD@YOUR_RDS_ENDPOINT:5432/philly_homecheck?sslmode=require
```

The `philly_homecheck` database itself is created once after connecting to the default `postgres` database:

```sql
CREATE DATABASE philly_homecheck;
```
