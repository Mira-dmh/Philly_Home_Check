# Philly HomeCheck (CIS 5500 project)

Same structure as the HW4 (WebDB) starter code: a Node.js/Express API in `server/` backed by the
PostgreSQL (PostGIS) database on AWS RDS, and a React (Vite) + MUI + recharts client in `client/`.

There are two versions of the website, both using the same API: `client/` (the original design, port 3000)
and `client-redesign/` (a second design with a different layout, port 3001). See [Two designs](#two-designs).

```
server/
  .gitignore            also ignores config.json (credentials)
  config.json           RDS credentials + server host/port (NOT committed, create it as shown below)
  config.example.json   template for config.json with a placeholder password (committed)
  sql/schema.sql        CREATE TABLE / view / extensions / base indexes (3NF `incidents` + view `incidents_local`, applied to the live database on Dec 7, 2026, together with the `text` SEPTA id columns)
  sql/load_data.sql     psql \copy script that loads the cleaned CSVs
  sql/reload_septa.sql  the one-transaction SEPTA reload that was run on the live database on Dec 7, 2026 (keep for reference)
  config.js             reads config.json, or environment variables on a deployed server (see Deployment)
  package.json / package-lock.json
  routes.js             route handlers: the 11 SQL queries (Q1–Q11) + 3 auxiliary search routes, all values passed as $1..$n placeholders
  queries/q11_compare_properties.sql  commented copy of Q11 (compare two homes); a test checks it matches routes.js
  server.js             maps every GET route to its handler
  validation.js         input checks shared by the routes (real calendar dates, numbers, paging); a bad value is a 400
  schema.js             Drizzle description of the tables (no geography columns)
  orm_routes.js         Route 11: /orm/properties, Q2 written with Drizzle
  __tests__/tests.js    Jest + supertest tests (live database)
  __tests__/error-handling.test.js  500/404 responses and Q7/Q9 materialized-view fallback
  __tests__/validation.test.js  offline test: 400 for every kind of bad input, without touching the database
  __tests__/property-attributes.test.js  property columns, geography, and missing values
  __tests__/compare-sql.test.js  offline test: Q11 in routes.js == queries/q11_compare_properties.sql, parameterized
  __tests__/results.json expected results used by the tests
client/
  .gitignore, index.html, vite.config.js, package.json / package-lock.json
  public/favicon.ico
  src/
    App.jsx, index.jsx, config.json (API host/port), styles.css (Philly HomeCheck design)
    components/  LazyTable.jsx, NavBar.jsx, PropertyCard.jsx, PropertyMap.jsx, SourceLink.jsx,
                 AddressSearch.jsx (address autocomplete), StopSearch.jsx (SEPTA stop autocomplete), DataCoverage.jsx (footer)
    pages/       HomePage.jsx, PropertiesPage.jsx, PropertyInfoPage.jsx, SafetyPage.jsx, ViolationsPage.jsx, TransitPage.jsx,
                 ComparePage.jsx (compare two homes, /compare)
    helpers/     formatter.js, api.js (API base URL: VITE_API_URL when deployed, config.json locally), sources.js
client-redesign/        second design of the same pages (same files as client/, plus the ones below)
  src/
    styles.css          dark canvas with color tiles, navigation rail, tabbed property report
    components/  Mural.jsx (tile murals), TopicIcon.jsx (line icons), PosterStat.jsx (dataset figure on topic pages)
```

## Setup (after cloning / pulling)

Everything except the database password is already in the repo. A teammate who pulls the project needs to:

### 1. Install Node.js

Node.js **20.19+ or 22.12+** (Vite 8 requires it; developed on Node 26). Check with `node -v`.
`npm` comes with Node.

### 2. Create `server/config.json`

This file holds the RDS credentials and is gitignored, so it is **not** in the repo. Copy the template
and put the real password in (get it from a teammate privately; never commit it or paste it in a public place):

```bash
cd philly-homecheck-site/server
cp config.example.json config.json
# edit config.json: replace the rds_password placeholder
```

The file should look like this:

```json
{
  "rds_host": "philly-homecheck.c67m00dabcia.us-east-1.rds.amazonaws.com",
  "rds_port": "5432",
  "rds_user": "philly_admin",
  "rds_password": "<password>",
  "rds_db": "philly_homecheck",
  "server_host": "localhost",
  "server_port": "8080"
}
```

`client/src/config.json` and `client-redesign/src/config.json` (where the two React apps look for the API) are
**committed** and already point to `localhost:8080`. They contain only a host and a port, no secrets, and the
apps import them, so keep both files in any zip or copy of the project. Only change them if you change
`server_port` above. Only `server/config.json` (the database password) is git-ignored and must never be committed
or zipped; `server/config.example.json` is a template with a placeholder password.

### 3. Make sure your network can reach the database

The RDS instance only accepts connections allowed by its AWS security group. If the server logs a
connection timeout (`ETIMEDOUT`) or `npm test` hangs, ask the AWS account owner to add your public IP
(inbound rule: PostgreSQL, TCP 5432, `<your IP>/32`) to the security group. Some campus/public Wi-Fi
networks block port 5432; try another network if it still times out.

You can test the connection directly (optional, needs `psql`):

```bash
psql "host=philly-homecheck.c67m00dabcia.us-east-1.rds.amazonaws.com port=5432 dbname=philly_homecheck user=philly_admin sslmode=require"
```

### 4. Install dependencies and run (two terminals)

```bash
# terminal 1: API on http://localhost:8080
cd philly-homecheck-site/server
npm install
npm start

# terminal 2: web app on http://localhost:3000 (opens the browser automatically)
cd philly-homecheck-site/client
npm install
npm start
```

Run `npm install` again whenever `package.json` changes after a pull. `node_modules/` is gitignored.

To see the second design, use a third terminal (the API from terminal 1 serves both):

```bash
# terminal 3: second design on http://localhost:3001
cd philly-homecheck-site/client-redesign
npm install
npm start
```

### 5. Run the tests (optional)

The suite has 135 tests (101 of them are offline validation cases in `validation.test.js`; about 93% statement coverage). Most of the rest use Jest + supertest against the live database (read-only), so stop the running
server first. `compare-sql.test.js` is offline and checks that Q11 in `routes.js` matches
`queries/q11_compare_properties.sql`.

```bash
cd philly-homecheck-site/server
npm test
```

### Troubleshooting

| Symptom | Fix |
|---------|-----|
| `Cannot find module './config.json'` | Step 2: create `server/config.json`. |
| `password authentication failed` | Wrong `rds_password` in `server/config.json`. |
| `ETIMEDOUT` / requests never finish | Step 3: your IP is not allowed in the RDS security group, or the network blocks 5432. |
| Web page loads but tables are empty | The API is not running, or `client/src/config.json` port doesn't match `server_port`. |
| `EADDRINUSE` on 8080 or 3000 | Something is already using the port: `lsof -ti:8080,3000 \| xargs kill`. |
| Vite errors about the Node version | Upgrade Node (step 1). |
| Q7 / Q9 pages take ~20 s | The materialized views are missing, so the server fell back to the original SQL. Create them: `node perf/run_sql.js perf/materialized_views.sql --confirm`. |
| Q7 / Q9 numbers look out of date after re-importing data | Refresh the views: `node perf/run_sql.js perf/refresh_materialized_views.sql --confirm`. |

## Deployment

The repo is set up to run as three services: the Express API and two static React builds (the original
design and the second design). `render.yaml` at the repo root describes all three for
[Render](https://render.com), but any host works as long as the settings below are provided.

| Service | Folder | Build | Start / publish | Settings |
|---------|--------|-------|-----------------|----------|
| API | `philly-homecheck-site/server` | `npm ci --omit=dev` | `node server.js` | environment variables `RDS_HOST`, `RDS_PORT`, `RDS_USER`, `RDS_PASSWORD`, `RDS_DB` (these replace `config.json`); the host sets `PORT` |
| Website | `philly-homecheck-site/client` | `npm ci && npm run build` | publish `dist/` | `VITE_API_URL` = public URL of the API, set **before** building |
| Website, second design | `philly-homecheck-site/client-redesign` | `npm ci && npm run build` | publish `dist/` | the same `VITE_API_URL` |

Steps on Render:

1. New > Blueprint, pick this GitHub repo. Render reads `render.yaml` and asks for `RDS_USER`,
   `RDS_PASSWORD` and `VITE_API_URL` (once for each of the two websites). Enter the database user and
   password; for `VITE_API_URL` enter the API address Render shows for `philly-homecheck-api`
   (`https://<name>.onrender.com`, no trailing slash), the same value for both websites.
2. Allow the API to reach the database: in the AWS console, add the outbound IP addresses Render lists
   for the API service (service page > Connect > Outbound) to the RDS security group as inbound
   PostgreSQL rules (TCP 5432). Without this every query times out.
3. Check `https://<api>.onrender.com/health` returns `{"status":"ok"}` and
   `https://<api>.onrender.com/search_stops?name=suburban` returns stops, then open the two website URLs
   (`philly-homecheck` is the original design, `philly-homecheck-redesign` the second one).
4. If `VITE_API_URL` changes, redeploy both websites so they are rebuilt with the new address.

Notes: the website must be served over the same scheme as the API (both `https`). On the free plan the
API sleeps after 15 minutes without traffic and the first request then takes up to a minute, so open
the site shortly before a demo. Every page URL has to fall back to `index.html` (the `routes` rewrite in
`render.yaml`); on another host configure the same single-page-app fallback. `GET /health` does not
query the database.

## Two designs

| | `client/` | `client-redesign/` |
|---|---|---|
| Local address | http://localhost:3000 | http://localhost:3001 |
| Layout | light page, top navigation bar, one long property report | dark canvas with color tiles, navigation rail on the left (bottom bar on phones), property report split into tabs |
| Controls | drop-down for the crime distance | buttons for the crime distance; tabs show how many records each section has |

Both call the same API routes and show the same data. Each folder has its own `package.json`, so a change
to a page has to be made in the folder (or folders) it should apply to. The second design also shows a
loading message while the slower lookups (crime nearby, routes at a stop, the map) are still running.

## API routes

| Route | Query | Parameters | Client page |
|-------|-------|------------|-------------|
| `GET /property/:parcel_number` | Q1 | route param | PropertyInfoPage, PropertyCard |
| `GET /properties` | Q2 | `zip_code`, `min_value`, `max_value` (defaults 19104 / 150000 / 700000), optional `page`, `page_size` | PropertiesPage, HomePage |
| `GET /property_violations/:opa_account_num` | Q3 | route param | PropertyInfoPage, PropertyCard |
| `GET /incident_categories` | Q4 | `start_date` (YYYY-MM-DD, default 2026-01-01), optional `end_date` (YYYY-MM-DD, inclusive); real New York calendar days, `start_date` <= `end_date`; the range is converted to UTC bounds on `dispatch_date_time` so index `perf_incidents_dispatch` can serve it (on live RDS after the index, Dec 7: one day 0.61 ms, January 14.1 ms, default call 128.5 ms) | SafetyPage |
| `GET /resolution_time/:opa_account_num` | Q5 | route param | PropertyInfoPage |
| `GET /nearby_incidents/:parcel_number` | Q6 | `radius_meters` (default 1000) | PropertyInfoPage, HomePage |
| `GET /high_violation_properties` | Q7 | optional `page`, `page_size` | ViolationsPage |
| `GET /stop_routes/:stop_id` | Q8 | route param | TransitPage, HomePage |
| `GET /high_violation_routes` | Q9 | optional `page`, `page_size` | TransitPage |
| `GET /open_violations` | Q10 | `address` (required) | ViolationsPage |
| `GET /compare_properties` | Q11 | `parcel_a`, `parcel_b` (both required, must differ) | ComparePage (`/compare?a=&b=`), PropertyInfoPage “Compare with another home” |
| `GET /orm/properties` | Q2 via Drizzle | same as `/properties` | — |
| `GET /search_properties` | auxiliary A1 | `address` (≥ 2 chars, contains match), optional `limit` (1–25, default 10) | AddressSearch (all pages) |
| `GET /search_stops` | auxiliary A2 | `name` (≥ 2 chars, contains match), optional `limit` (1–25, default 10) | StopSearch (HomePage, TransitPage) |
| `GET /nearby_stops/:parcel_number` | auxiliary A3 | route param, optional `radius_meters` (default 500, max 2000), `limit` | PropertyInfoPage, TransitPage |

Users never type a parcel number or a SEPTA stop ID: they pick an address or stop name from an
autocomplete list (`/search_properties`, `/search_stops`), and the client passes the `parcel_number` /
`stop_id` of the chosen option to the Q1–Q10 routes. `/search_properties` groups condo units that share
an address (`parcel_count`) and takes ~0.02–0.3 s (trigram GIN index `perf_properties_address_trgm` on `address_normalized`); `/search_stops` takes ~0.03–0.07 s and only returns stops served by at least one route.

Q7 and Q9 take no parameters. They read two materialized views (`mv_property_violation_stats`,
`mv_route_high_violation_stats`, defined in `perf/materialized_views.sql`) and take ~0.2 s and a few ms;
computed from the base tables they need ~20 s. If the views are missing the server falls back to the
original SQL. The full result is still cached for 10 minutes and paginated from the cache.

Errors: a database error returns `500 {"error": "Database error"}` (not an empty `200`);
`/property/:parcel_number` returns `404 {"error": "Property not found"}` for an unknown parcel; invalid
parameters return `400 {"error": ...}` before any query runs (`validation.js`): dates must be real calendar dates
(`2026-13-45` is rejected) and `start_date` must not be after `end_date`; `min_value`, `max_value`, `radius_meters`
and `limit` must be plain decimal numbers in range (and `min_value` <= `max_value`); `page` is an integer 1–1,000,000
and `page_size` 1–1,000; a parameter given twice (`?a=1&a=2`) or a NUL byte (`%00`) in a route parameter is a 400.
A PostgreSQL data exception (SQLSTATE class 22) that still slips through is also reported as 400.

### Q11: compare two homes (`GET /compare_properties?parcel_a=886760975&parcel_b=033185300`)

Full SQL with comments: `server/queries/q11_compare_properties.sql`. CTEs: `selected` (the two
parcels, primary-key lookup, `LPAD(parcel_number, 9, '0')` for the violation join), `city_resolution`
(citywide average days to resolve, same rule as Q5), `violation_stats` (total / open / average
resolution days), `nearby_incident_categories` + `incident_stats` (incidents within 1 km via
`ST_DWithin`, most common category), `stop_stats` (stops within 500 m) and a `LATERAL` KNN lookup of
the nearest stop served by a route; the final self-join of `combined` adds the comparison fields.

Returns 2 rows (side `A` = `parcel_a`, `B` = `parcel_b`), each with: `side, parcel_number,
address_normalized, zip_code, market_value, year_built, number_of_bedrooms, number_of_bathrooms,
total_violations, open_violations, avg_resolution_days, city_avg_resolution_days,
latest_violation_date, incidents_within_1km, top_offense_category, top_offense_count,
stops_within_500m, nearest_stop_name, nearest_stop_meters, resolution_vs_city_days,
value_difference` (this home minus the other) and `violations_vs_other, open_violations_vs_other,
incidents_vs_other, stops_vs_other` (`Fewer` / `More` / `Same`). 400 if a parcel is missing or both are
the same property (`33185300` is treated as `033185300`), 404 if either is not found. Takes ~0.5 s (the 1 km
incident search uses the GiST index `perf_incidents_geog_gist`).

## Query performance

Measured with `perf/time_queries.js` against RDS (median `EXPLAIN ANALYZE` execution time of 5 runs,
Dec 2 2026, after the parcel-number fix). Full plans in `perf/results/before_v2/` and `perf/results/after/`;
report and chart in `perf/results/report_before_v2_vs_after/`. See `perf/README.md`.

| Query | Before | After indexes only | After (indexes + rewrites / views) |
|-------|--------|--------------------|------------------------------------|
| Q5 resolution time | 0.84 s | 1.07 s | 0.37 s |
| Q6 crime within 1 km | 0.15 s | 0.01 s | 0.01 s |
| Q6 crime within 2 km | 0.15 s | 0.04 s | 0.03 s |
| Q7 high-violation properties near transit | **20.31 s** | 15.97 s | 0.23 s |
| Q9 routes near high-violation properties | **23.52 s** | 23.57 s | < 0.01 s |
| Q10 open violations at an address | 0.50 s | < 0.01 s | < 0.01 s |
| Q11 compare two homes | 1.06 s | 0.50 s | 0.56 s |

What changed: `perf/optimize.sql` (GiST on `incidents.geog`, B-tree on `violations(opa_account_num, violationstatus)`,
expression index on `UPPER(TRIM(address_normalized))`, partial covering index for resolved violations,
`(zip_code, market_value)`, trigram GIN on `address_normalized`, `ANALYZE`); Q5 rewritten to read one
property's violations through the index and the citywide average only for its categories; Q7 and Q9
precomputed in materialized views (`perf/materialized_views.sql`, refresh with
`perf/refresh_materialized_views.sql` after every data import). Q7/Q9 results are identical to the
original SQL (Q7 now breaks ties by `parcel_number`). Undo everything with `perf/rollback.sql`.

## Parcel numbers

Parcel numbers are 9-digit strings with leading zeros (`033185300`). The original
`properties_import_processed.xlsx` stored `parcel_number` as a number, which dropped the zero for
55,396 parcels; it was regenerated with the column as zero-padded text and the database was updated
(Nov 18 2026), so `properties.parcel_number` now matches `violations.opa_account_num` for every parcel.
The server still pads all-digit IDs shorter than 9 digits so older links keep working.

## Data coverage

Measured in the database (Nov 13, 2026). Times are America/New_York.

| Table | Rows | Coverage | Source |
|-------|------|----------|--------|
| `properties` | 583,717 | OPA snapshot (no date column); `year_built` up to 2026 | OpenDataPhilly – Properties and Assessment History |
| `violations` | 730,887 | `violationdate` Jan 1, 2019 – Oct 17, 2026; resolutions Apr 30, 2019 – Oct 17, 2026; 90,357 still OPEN | OpenDataPhilly – L&I Code Violations, 2019 to present |
| `incidents` | 120,733 | Jan 1 – Oct 16, 2026 (71 rows dated Dec 31, 2025: late-evening incidents whose UTC dispatch time is Jan 1) | OpenDataPhilly – Crime Incidents 2026 |
| `septa_stops` / `septa_transit_routes` / `stop_routes` | 14,278 / 178 / 20,400 (the cleaned files; the deployed database was reloaded on Dec 7, 2026, after the first import had cut long stop ids to 50 characters and lost 1,202 pairs). 478 stops have no coordinates and 627 stops have no route (stations, entrances, pathway nodes and boarding areas, which GTFS does not attach to trips) | SEPTA GTFS schedule, effective Sep 27, 2026 (snapshot). Bus feed valid Sep 27, 2026 – Feb 20, 2027; Regional Rail feed valid Sep 27 – Nov 21, 2026 (from `google_bus.zip` / `google_rail.zip` calendars). | SEPTA GTFS |

The footer of every page (`client/src/components/DataCoverage.jsx`) shows the same summary; update it if the data is reloaded.
