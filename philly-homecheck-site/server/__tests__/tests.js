const { expect } = require('@jest/globals');
const supertest = require('supertest');
const app = require('../server');
const { connection } = require('../routes');
const { pool } = require('../orm_routes');

const results = require("./results.json")

// These tests hit the live RDS database configured in config.json (same approach as HW4).
// Sample values: parcel 33185300 / OPA account 033185300 = 912 S 58TH ST. (properties.parcel_number
// lost the leading zero for 8-digit parcels during loading, violations.opa_account_num kept it.)
jest.setTimeout(180000);
afterAll(async () => {
  await connection.end();
  await pool.end();
});

test('GET /property/33185300', async () => {
  await supertest(app).get('/property/33185300')
    .expect(200)
    .then((res) => {
      expect(res.body).toStrictEqual(results.property);
    });
});

test('GET /property/000000000 (not found)', async () => {
  await supertest(app).get('/property/000000000')
    .expect(200)
    .then((res) => {
      expect(res.body).toStrictEqual({});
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
      expect(res.body[0]).toStrictEqual({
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
      expect(Object.keys(res.body[0])).toStrictEqual(Object.keys(sqlRes.body[0]));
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

test('GET /nearby_incidents/33185300', async () => {
  await supertest(app).get('/nearby_incidents/33185300')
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
    .expect(200)
    .then((res) => {
      expect(res.body).toStrictEqual({});
    });
});
