// Philly HomeCheck API server (Express).
//
// Maps every GET route to its handler in routes.js (Q1-Q11, auxiliary search routes A1-A3) and orm_routes.js
// (/orm/properties, Q2 written with Drizzle). All routes are read-only. Run locally with `npm start`
// (needs config.json, see config.js); on Render the same file is started with `node server.js`.
// Exported without listening when required by the Jest tests.
const express = require('express');
const cors = require('cors');
const config = require('./config');
const routes = require('./routes');
const ormRoutes = require('./orm_routes');

const app = express();
app.use(cors({
  origin: '*',
}));

// Lightweight check that the server is up (does not touch the database); used by the hosting platform
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// Accept parcel numbers that lost their leading zero (e.g. old links to /property/33185300)
for (const name of ['parcel_number', 'opa_account_num']) {
  app.param(name, (req, res, next, value) => { req.params[name] = routes.normalizeParcel(value); next(); });
}
// PostgreSQL text cannot contain a NUL byte (%00 in the URL); answer 400 instead of letting the query fail with 500
for (const name of ['parcel_number', 'opa_account_num', 'stop_id']) {
  app.param(name, (req, res, next, value) => (
    value.includes('\u0000') ? res.status(400).json({ error: `${name} contains an invalid character` }) : next()
  ));
}

// We use express to define our various API endpoints and
// provide their handlers that we implemented in routes.js
app.get('/property/:parcel_number', routes.property);                       // Q1
app.get('/properties', routes.properties);                                  // Q2
app.get('/property_violations/:opa_account_num', routes.property_violations); // Q3
app.get('/incident_categories', routes.incident_categories);                // Q4
app.get('/resolution_time/:opa_account_num', routes.resolution_time);       // Q5
app.get('/nearby_incidents/:parcel_number', routes.nearby_incidents);       // Q6
app.get('/high_violation_properties', routes.high_violation_properties);    // Q7
app.get('/stop_routes/:stop_id', routes.stop_routes);                       // Q8
app.get('/high_violation_routes', routes.high_violation_routes);            // Q9
app.get('/open_violations', routes.open_violations);                        // Q10
app.get('/compare_properties', routes.compare_properties);                  // Q11 compare two homes

// Auxiliary routes: let users search by address / stop name instead of parcel number / stop ID
app.get('/search_properties', routes.search_properties);                    // A1 address autocomplete
app.get('/search_stops', routes.search_stops);                              // A2 SEPTA stop autocomplete
app.get('/nearby_stops/:parcel_number', routes.nearby_stops);               // A3 stops near a property

// The same data as /properties (Q2) served through the Drizzle ORM, implemented in orm_routes.js
app.get('/orm/properties', ormRoutes.orm_properties);

// Only listen when run directly (npm start), so the Jest tests can import app without holding a port open
if (require.main === module) {
  app.listen(config.server_port, () => {
    console.log(`Server running at http://${config.server_host}:${config.server_port}/`)
  });
}

module.exports = app;
