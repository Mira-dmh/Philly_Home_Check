const { expect } = require('@jest/globals');
const supertest = require('supertest');
const app = require('../server');
const { connection } = require('../routes');
const { pool } = require('../orm_routes');

const results = require("./results.json")

// These tests hit the live RDS database configured in config.json (same approach as HW4).
// Sample values: parcel 033185300 / OPA account 033185300 = 912 S 58TH ST. (properties.parcel_number
// lost the leading zero for 8-digit parcels during loading, violations.opa_account_num kept it.)
jest.setTimeout(180000);
afterAll(async () => {
  await connection.end();
  await pool.end();
});

test('GET /health', async () => {
  await supertest(app).get('/health')
    .expect(200)
    .then((res) => {
      expect(res.body).toStrictEqual({ status: 'ok' });
    });
});

test('GET /property/033185300', async () => {
  await supertest(app).get('/property/033185300')
    .expect(200)
    .then((res) => {
      expect(res.body).toMatchObject(results.property);
    });
});

test('GET /property/000000000 (not found)', async () => {
  await supertest(app).get('/property/000000000')
    .expect(404)
    .then((res) => {
      expect(res.body).toStrictEqual({ error: 'Property not found' });
    });
});

test('GET /property/33185300 (8-digit link is padded to 033185300)', async () => {
  await supertest(app).get('/property/33185300')
    .expect(200)
    .then((res) => {
      expect(res.body.parcel_number).toEqual('033185300');
    });
});

test('GET /properties', async () => {
  await supertest(app).get('/properties?zip_code=19104&min_value=150000&max_value=700000')
    .expect(200)
    .then((res) => {
      expect(res.body.length).toBeGreaterThan(0);
      const values = res.body.map(r => r.market_value);
      values.forEach(v => { expect(v).toBeGreaterThanOrEqual(150000); expect(v).toBeLessThanOrEqual(700000); });
      expect([...values].sort((a, b) => b - a)).toStrictEqual(values);
      expect(res.body[0]).toMatchObject({
        parcel_number: expect.any(String),
        address_normalized: expect.any(String),
        market_value: expect.any(Number),
        number_of_bedrooms: res.body[0].number_of_bedrooms,
        number_of_bathrooms: res.body[0].number_of_bathrooms,
      });
    });
});

test('GET /properties page 2', async () => {
  await supertest(app).get('/properties?zip_code=19104&min_value=150000&max_value=700000&page=2&page_size=5')
    .expect(200)
    .then((res) => {
      expect(res.body.length).toEqual(5);
    });
});

test('GET /properties invalid value', async () => {
  await supertest(app).get('/properties?min_value=abc').expect(400);
});

test('GET /orm/properties page 2 matches /properties page 2', async () => {
  const sqlRes = await supertest(app).get('/properties?zip_code=19104&min_value=150000&max_value=700000&page=2&page_size=10');
  await supertest(app).get('/orm/properties?zip_code=19104&min_value=150000&max_value=700000&page=2&page_size=10')
    .expect(200)
    .then((res) => {
      expect(res.body.map(r => r.market_value)).toStrictEqual(sqlRes.body.map(r => r.market_value));
      res.body.forEach((row, index) => expect(sqlRes.body[index]).toMatchObject(row));
    });
});

test('GET /property_violations/033185300', async () => {
  await supertest(app).get('/property_violations/033185300')
    .expect(200)
    .then((res) => {
      expect(res.body).toStrictEqual(results.property_violations);
    });
});

test('GET /incident_categories', async () => {
  await supertest(app).get('/incident_categories?start_date=2026-01-01')
    .expect(200)
    .then((res) => {
      expect(res.body.length).toBeGreaterThan(0);
      res.body.forEach(r => expect(r.year).toBeGreaterThanOrEqual(2026));
      expect(res.body[0]).toStrictEqual({
        year: expect.any(Number),
        offense_category: expect.any(String),
        incident_count: expect.any(Number),
      });
    });
  await supertest(app).get('/incident_categories?start_date=bad').expect(400);
  await supertest(app).get('/incident_categories?start_date=2026-13-45').expect(400);   // was a 500
  await supertest(app).get('/incident_categories?start_date=2026-06-01&end_date=2026-01-01').expect(400);
});

test('GET /incident_categories with end_date counts only that range', async () => {
  const all = await supertest(app).get('/incident_categories?start_date=2026-01-01').expect(200);
  const jan = await supertest(app).get('/incident_categories?start_date=2026-01-01&end_date=2026-01-31').expect(200);
  const total = (rows) => rows.reduce((sum, r) => sum + r.incident_count, 0);
  expect(total(jan.body)).toBeGreaterThan(0);
  expect(total(jan.body)).toBeLessThan(total(all.body));
});

test('GET /resolution_time/033185300', async () => {
  await supertest(app).get('/resolution_time/033185300')
    .expect(200)
    .then((res) => {
      expect(res.body.length).toBeGreaterThan(0);
      expect(res.body[0]).toStrictEqual({
        opa_account_num: '033185300',
        category: expect.any(String),
        violations_with_resolution_time: expect.any(Number),
        property_avg_resolution_days: expect.any(Number),
        city_avg_resolution_days: expect.any(Number),
        difference_days: expect.any(Number),
        comparison: expect.stringMatching(/^(Above|Below|Equal to) Average$/),
      });
    });
});

test('GET /nearby_incidents/033185300', async () => {
  await supertest(app).get('/nearby_incidents/033185300')
    .expect(200)
    .then((res) => {
      expect(res.body.length).toBeGreaterThan(0);
      expect(res.body[0].frequency_rank).toEqual(1);
      res.body.forEach(r => expect(r.avg_distance_meters).toBeLessThanOrEqual(1000));
    });
});

test('GET /high_violation_properties', async () => {
  await supertest(app).get('/high_violation_properties?page=1&page_size=10')
    .expect(200)
    .then((res) => {
      expect(res.body.length).toEqual(10);
      res.body.forEach(r => expect(r.nearest_stop_meters).toBeLessThanOrEqual(500));
      res.body.forEach(r => expect(r.nearby_stop_count).toBeGreaterThan(0));
      const counts = res.body.map(r => r.violation_count);
      expect([...counts].sort((a, b) => b - a)).toStrictEqual(counts);
    });
});

test('GET /stop_routes/bus_10', async () => {
  await supertest(app).get('/stop_routes/bus_10')
    .expect(200)
    .then((res) => {
      expect(res.body).toStrictEqual(results.stop_routes);
    });
});

test('GET /high_violation_routes', async () => {
  await supertest(app).get('/high_violation_routes')
    .expect(200)
    .then((res) => {
      expect(res.body.length).toBeGreaterThan(0);
      expect(res.body[0].route_rank).toEqual(1);
    });
});

test('GET /open_violations', async () => {
  await supertest(app).get('/open_violations?address=5400 lindbergh blvd')
    .expect(200)
    .then((res) => {
      expect(res.body.length).toBeGreaterThan(0);
      expect(res.body[0].address_normalized).toEqual('5400 LINDBERGH BLVD');
    });
  await supertest(app).get('/open_violations').expect(400);
});

test('SQL injection attempt is treated as a plain value', async () => {
  await supertest(app).get(`/property/${encodeURIComponent("' OR '1'='1")}`)
    .expect(404)
    .then((res) => {
      expect(res.body).toStrictEqual({ error: 'Property not found' });
    });
});

/*******************************************************************
 * Auxiliary routes: address / stop-name search, stops near a home *
 *******************************************************************/

test('GET /search_properties finds an address by part of it', async () => {
  await supertest(app).get('/search_properties?address=912 s 58th')
    .expect(200)
    .then((res) => {
      expect(res.body).toContainEqual({
        parcel_number: '033185300',
        address_normalized: '912 S 58TH ST',
        zip_code: '19143',
        parcel_count: 1,
      });
    });
});

test('GET /search_properties lists addresses starting with the text first, respects limit', async () => {
  await supertest(app).get('/search_properties?address=5400 lindbergh&limit=5')
    .expect(200)
    .then((res) => {
      expect(res.body.length).toBeGreaterThan(0);
      expect(res.body.length).toBeLessThanOrEqual(5);
      expect(res.body[0].address_normalized).toEqual('5400 LINDBERGH BLVD');
      expect(res.body[0]).toStrictEqual({
        parcel_number: expect.any(String),
        address_normalized: expect.any(String),
        zip_code: expect.any(String),
        parcel_count: expect.any(Number),
      });
    });
});

test('GET /search_properties validation and wildcard escaping', async () => {
  await supertest(app).get('/search_properties').expect(400);
  await supertest(app).get('/search_properties?address=1').expect(400);
  await supertest(app).get('/search_properties?address=walnut&limit=100').expect(400);
  // % and _ are matched literally, so they do not turn into "match everything"
  await supertest(app).get('/search_properties?address=%25%25')
    .expect(200)
    .then((res) => {
      expect(res.body).toStrictEqual([]);
    });
});

test('GET /search_stops finds a stop by name with the routes serving it', async () => {
  await supertest(app).get('/search_stops?name=roosevelt blvd %26 woodward')
    .expect(200)
    .then((res) => {
      const stop = res.body.find(s => s.stop_id === 'bus_10');
      expect(stop).toStrictEqual({
        stop_id: 'bus_10',
        stop_name: 'Roosevelt Blvd & Woodward St',
        routes: expect.any(String),
        route_type: 3,
      });
      // every stop returned by the search has at least one route, so Q8 returns data for it
      res.body.forEach(s => expect(s.routes.length).toBeGreaterThan(0));
    });
});

test('GET /search_stops validation', async () => {
  await supertest(app).get('/search_stops?name=a').expect(400);
  await supertest(app).get('/search_stops?name=market&limit=0').expect(400);
});

test('GET /nearby_stops/033185300', async () => {
  await supertest(app).get('/nearby_stops/033185300?radius_meters=500&limit=5')
    .expect(200)
    .then((res) => {
      expect(res.body.length).toEqual(5);
      expect(res.body[0]).toStrictEqual({
        stop_id: expect.any(String),
        stop_name: expect.any(String),
        distance_meters: expect.any(Number),
        routes: expect.any(String),
        route_type: expect.any(Number),
      });
      const distances = res.body.map(s => s.distance_meters);
      distances.forEach(d => expect(d).toBeLessThanOrEqual(500));
      expect([...distances].sort((a, b) => a - b)).toStrictEqual(distances);
    });
});

test('GET /nearby_stops validation and unknown parcel', async () => {
  await supertest(app).get('/nearby_stops/033185300?radius_meters=5000').expect(400);
  await supertest(app).get('/nearby_stops/000000000')
    .expect(200)
    .then((res) => {
      expect(res.body).toStrictEqual([]);
    });
});

/*****************************************************************
 * Q11: compare two properties (886760975 = 5400 LINDBERGH BLVD, *
 * 033185300 = 912 S 58TH ST, a parcel with a leading zero)                  *
 *****************************************************************/

test('GET /compare_properties returns both homes side by side', async () => {
  await supertest(app).get('/compare_properties?parcel_a=886760975&parcel_b=033185300')
    .expect(200)
    .then((res) => {
      expect(res.body.length).toEqual(2);
      const [a, b] = res.body;
      expect(a).toMatchObject({
        side: 'A',
        parcel_number: '886760975',
        address_normalized: '5400 LINDBERGH BLVD',
        zip_code: '19143',
        market_value: expect.any(Number),
        total_violations: expect.any(Number),
        open_violations: expect.any(Number),
        city_avg_resolution_days: expect.any(Number),
        incidents_within_1km: expect.any(Number),
        top_offense_category: expect.any(String),
        stops_within_500m: expect.any(Number),
        nearest_stop_name: expect.any(String),
        nearest_stop_meters: expect.any(Number),
      });
      expect(b).toMatchObject({ side: 'B', parcel_number: '033185300', address_normalized: '912 S 58TH ST' });
      // the leading-zero fix: 912 S 58TH ST has violations under OPA account 033185300
      expect(b.total_violations).toBeGreaterThan(0);
      expect(b.open_violations).toBeLessThanOrEqual(b.total_violations);
      // comparison fields are mirror images of each other
      expect(a.value_difference).toBeCloseTo(a.market_value - b.market_value);
      expect(b.value_difference).toBeCloseTo(-a.value_difference);
      const opposite = { Fewer: 'More', More: 'Fewer', Same: 'Same' };
      ['violations_vs_other', 'open_violations_vs_other', 'incidents_vs_other', 'stops_vs_other']
        .forEach(f => expect(b[f]).toEqual(opposite[a[f]]));
      expect(a.city_avg_resolution_days).toEqual(b.city_avg_resolution_days);
    });
});

test('GET /compare_properties validation and not found', async () => {
  await supertest(app).get('/compare_properties?parcel_a=886760975').expect(400);
  await supertest(app).get('/compare_properties?parcel_b=886760975').expect(400);
  await supertest(app).get('/compare_properties?parcel_a=033185300&parcel_b=033185300').expect(400);
  await supertest(app).get('/compare_properties?parcel_a=886760975&parcel_b=000000000').expect(404);
});
