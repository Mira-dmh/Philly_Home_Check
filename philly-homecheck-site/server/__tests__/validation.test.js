// Unit tests (no database): bad input answers 400 before any query runs.
// pg is mocked, so these tests also prove that a rejected request never reaches the database.
const mockQuery = jest.fn();
jest.mock('pg', () => ({
  types: { setTypeParser: jest.fn() },
  Pool: jest.fn(() => ({ query: mockQuery, connect: jest.fn(), end: jest.fn() })),
}));
jest.mock('../config.json', () => ({}), { virtual: true });
const supertest = require('supertest');
const app = require('../server');
const { queryString, parseIsoDate, isNumber, parsePagination } = require('../validation');

beforeEach(() => mockQuery.mockReset());
const silence = () => jest.spyOn(console, 'log').mockImplementation(() => {});

describe('parseIsoDate', () => {
  test.each(['2026-01-01', '2024-02-29', '2026-12-31', '1999-07-04'])('accepts %s', (d) => {
    expect(parseIsoDate(d)).toBe(d);
  });
  test.each([
    '2026-13-45', '2026-00-10', '2026-02-29', '2026-04-31', '2026-1-1', '26-01-01', '2026/01/01',
    '2026-01-01T00:00:00', '0000-01-01', '0999-01-01', ' 2026-01-01', '', 'bad', null, undefined, 20260101, ['2026-01-01'],
  ])('rejects %p', (d) => {
    expect(parseIsoDate(d)).toBeNull();
  });
});

describe('isNumber', () => {
  test.each(['0', '150000', '-3', '+2.5', '.5', '7.', 5, 0.25])('accepts %p', (v) => expect(isNumber(v)).toBe(true));
  test.each(['', ' ', 'abc', '1e3', '0x10', 'Infinity', 'NaN', '1,000', null, undefined, NaN, Infinity, ['5']])(
    'rejects %p', (v) => expect(isNumber(v)).toBe(false));
});

describe('queryString', () => {
  test('passes strings, keeps undefined, rejects arrays and objects', () => {
    expect(queryString('a')).toBe('a');
    expect(queryString(undefined)).toBeUndefined();
    expect(queryString(['a', 'b'])).toBeNull();
    expect(queryString({ a: 'b' })).toBeNull();
  });
});

describe('parsePagination', () => {
  test('no paging, defaults and valid values', () => {
    expect(parsePagination({})).toEqual({ page: null, pageSize: 10 });
    expect(parsePagination({ page: '2' })).toEqual({ page: 2, pageSize: 10 });
    expect(parsePagination({ page: '3', page_size: '25' })).toEqual({ page: 3, pageSize: 25 });
  });
  test.each([
    { page: '0' }, { page: '-1' }, { page: 'abc' }, { page: '1.5' }, { page: '99999999999999999999' }, { page: ['1', '2'] },
    { page: '1', page_size: '0' }, { page: '1', page_size: 'x' }, { page: '1', page_size: '1001' }, { page_size: '-5' },
  ])('rejects %p', (query) => {
    expect(parsePagination(query).error).toEqual(expect.any(String));
  });
});

describe('HTTP routes answer 400 without querying the database', () => {
  test.each([
    // Q4: dates must be real calendar dates, start <= end
    '/incident_categories?start_date=2026-13-45',
    '/incident_categories?start_date=2026-02-29',
    '/incident_categories?start_date=2026-1-1',
    '/incident_categories?start_date=bad',
    '/incident_categories?start_date=',
    '/incident_categories?start_date=2026-01-01&start_date=2026-02-01',
    '/incident_categories?start_date=2026-01-01&end_date=2026-13-45',
    '/incident_categories?start_date=2026-06-01&end_date=2026-01-01',
    '/incident_categories?end_date=2025-12-31',
    // Q2 and the ORM twin
    '/properties?min_value=abc',
    '/properties?min_value=%20&max_value=5',
    '/properties?max_value=Infinity',
    '/properties?min_value=900000&max_value=100000',
    '/properties?zip_code=19104&zip_code=19103',
    '/properties?zip_code=12345678901',
    '/properties?page=0',
    '/properties?page=abc&page_size=10',
    '/properties?page=1&page_size=100000',
    '/orm/properties?min_value=abc',
    '/orm/properties?min_value=900000&max_value=100000',
    '/orm/properties?page=-2',
    '/orm/properties?page=1&page_size=abc',
    // Q7 / Q9 paging
    '/high_violation_properties?page=0',
    '/high_violation_routes?page=1&page_size=0',
    // Q6 / A3 radius and limit
    '/nearby_incidents/033185300?radius_meters=0',
    '/nearby_incidents/033185300?radius_meters=1e3',
    '/nearby_incidents/033185300?radius_meters=5001',
    '/nearby_incidents/033185300?radius_meters=1&radius_meters=2',
    '/nearby_stops/033185300?radius_meters=2001',
    '/nearby_stops/033185300?limit=2.5',
    // Q10, A1, A2
    '/open_violations',
    '/open_violations?address=a&address=b',
    '/search_properties?address=1',
    '/search_properties?address=a&address=b',
    '/search_properties?address=walnut&limit=26',
    '/search_stops?name=a',
    '/search_stops?name=market&limit=abc',
    // Q11
    '/compare_properties?parcel_a=886760975',
    '/compare_properties?parcel_a=886760975&parcel_a=033185300&parcel_b=1',
    '/compare_properties?parcel_a=33185300&parcel_b=033185300',
    // NUL byte in a route parameter (PostgreSQL text cannot hold it)
    '/property/%00',
    '/property_violations/033185300%00',
    '/stop_routes/bus_10%00',
  ])('GET %s', async (url) => {
    const res = await supertest(app).get(url);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe('valid input still reaches the database', () => {
  test('Q4 default and explicit date range; end_date adds a second bound', async () => {
    mockQuery.mockResolvedValue({ rows: [{ year: 2026, offense_category: 'Thefts', incident_count: 3 }] });
    let res = await supertest(app).get('/incident_categories');
    expect(res.status).toBe(200);
    expect(mockQuery.mock.calls[0][1]).toEqual(['2026-01-01']);
    // the filter is a range on the stored UTC timestamp (sargable), not on a derived local date
    const defaultSql = mockQuery.mock.calls[0][0];
    expect(defaultSql).toMatch(/WHERE dispatch_date_time >= \(\(\$1::date\)::timestamp AT TIME ZONE 'America\/New_York' AT TIME ZONE 'UTC'\)/);
    expect(defaultSql).not.toMatch(/dispatch_date_time </);       // no upper bound without end_date
    expect(defaultSql).not.toMatch(/incident_date|incident_time|\bhour\b/);

    res = await supertest(app).get('/incident_categories?start_date=2024-02-29&end_date=2024-02-29');
    expect(res.status).toBe(200);
    expect(mockQuery.mock.calls[1][1]).toEqual(['2024-02-29', '2024-02-29']);
    // end_date is inclusive: the bound is the start of the following New York day, exclusive
    expect(mockQuery.mock.calls[1][0]).toMatch(/dispatch_date_time < \(\(\$2::date \+ 1\)::timestamp AT TIME ZONE 'America\/New_York' AT TIME ZONE 'UTC'\)/);
  });

  test('Q2 passes validated paging to LIMIT/OFFSET', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ name: 'parcel_number', type: 'text' }] })
      .mockResolvedValueOnce({ rows: [] });
    const res = await supertest(app).get('/properties?min_value=1&max_value=2&page=3&page_size=5');
    expect(res.status).toBe(200);
    expect(mockQuery.mock.calls[1][1]).toEqual(['19104', '1', '2', 5, 10]);
  });
});

describe('database errors', () => {
  test('a PostgreSQL data exception (class 22) is a 400, other errors stay 500', async () => {
    const log = silence();
    mockQuery.mockRejectedValueOnce(Object.assign(new Error('invalid input syntax'), { code: '22P02' }));
    let res = await supertest(app).get('/stop_routes/bus_10');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid parameter value' });

    mockQuery.mockRejectedValueOnce(Object.assign(new Error('boom'), { code: '08006' }));
    res = await supertest(app).get('/stop_routes/bus_10');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Database error' });
    log.mockRestore();
  });

  test('the ORM route returns 500, not an empty 200, when the query fails', async () => {
    const log = silence();
    mockQuery.mockRejectedValue(new Error('connection terminated'));
    const res = await supertest(app).get('/orm/properties');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Database error' });
    log.mockRestore();
  });
});
