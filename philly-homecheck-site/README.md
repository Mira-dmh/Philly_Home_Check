# Philly HomeCheck (CIS 5500 project)

Same structure as the HW4 (WebDB) starter code: a Node.js/Express API in `server/` backed by the
PostgreSQL (PostGIS) database on AWS RDS, and a React (Vite) + MUI + recharts client in `client/`.

```
server/
  .gitignore            also ignores config.json (credentials)
  config.json           RDS credentials + server host/port (NOT committed, create it as shown below)
  package.json / package-lock.json
  routes.js             route handlers: the 10 SQL queries, all values passed as $1..$n placeholders
  server.js             maps every GET route to its handler
  schema.js             Drizzle description of the tables (no geography columns)
  orm_routes.js         Route 11: /orm/properties, Q2 written with Drizzle
  __tests__/tests.js    Jest + supertest tests (live database)
  __tests__/results.json expected results used by the tests
client/
  .gitignore, index.html, vite.config.js, package.json / package-lock.json
  public/favicon.ico
  src/
    App.jsx, index.jsx, config.json (API host/port), styles.css (Philly HomeCheck design)
    components/  LazyTable.jsx, NavBar.jsx, PropertyCard.jsx
    pages/       HomePage.jsx, PropertiesPage.jsx, PropertyInfoPage.jsx, SafetyPage.jsx, ViolationsPage.jsx, TransitPage.jsx
    helpers/     formatter.js
```

## Setup

Create `server/config.json` (ask a teammate for the password; never commit this file):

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

```bash
cd server && npm install && npm start     # API on http://localhost:8080
cd client && npm install && npm start     # app on http://localhost:3000
cd server && npm test                     # stop the server first
```

## API routes

| Route | Query | Parameters | Client page |
|-------|-------|------------|-------------|
| `GET /property/:parcel_number` | Q1 | route param | PropertyInfoPage, PropertyCard |
| `GET /properties` | Q2 | `zip_code`, `min_value`, `max_value` (defaults 19104 / 150000 / 700000), optional `page`, `page_size` | PropertiesPage, HomePage |
| `GET /property_violations/:opa_account_num` | Q3 | route param | PropertyInfoPage, PropertyCard |
| `GET /incident_categories` | Q4 | `start_date` (YYYY-MM-DD, default 2026-01-01) | SafetyPage |
| `GET /resolution_time/:opa_account_num` | Q5 | route param | PropertyInfoPage |
| `GET /nearby_incidents/:parcel_number` | Q6 | `radius_meters` (default 1000) | PropertyInfoPage, HomePage |
| `GET /high_violation_properties` | Q7 | optional `page`, `page_size` | ViolationsPage |
| `GET /stop_routes/:stop_id` | Q8 | route param | TransitPage, HomePage |
| `GET /high_violation_routes` | Q9 | optional `page`, `page_size` | TransitPage |
| `GET /open_violations` | Q10 | `address` (required) | ViolationsPage |
| `GET /orm/properties` | Q2 via Drizzle | same as `/properties` | — |

Q7 and Q9 take no parameters and need ~20 s on RDS, so the server caches their full result for
10 minutes and paginates from the cache.

## Known data issue

`properties.parcel_number` lost its leading zero for 55,396 parcels (e.g. `33185300`), while
`violations.opa_account_num` keeps 9 digits (`033185300`). Joins on `v.opa_account_num = p.parcel_number`
(Q7, Q9, Q10) miss those parcels. The client pads parcel numbers to 9 digits before calling
`/property_violations` and `/resolution_time`. Permanent fix (no collisions found):
`UPDATE properties SET parcel_number = LPAD(parcel_number, 9, '0') WHERE LENGTH(parcel_number) = 8;`
