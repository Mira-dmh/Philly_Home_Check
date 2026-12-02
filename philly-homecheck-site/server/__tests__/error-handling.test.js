// Unit tests (no database): DB errors return 500 with { error }, a missing property returns 404,
// and Q7/Q9 fall back to the original SQL when the materialized views do not exist.
const mockQuery = jest.fn();
jest.mock('pg', () => ({
  types: { setTypeParser: jest.fn() },
  Pool: jest.fn(() => ({ query: mockQuery, connect: jest.fn() })),
}));
jest.mock('../config.json', () => ({}), { virtual: true });
const routes = require('../routes');
const response = () => ({ json: jest.fn(), status: jest.fn().mockReturnThis() });

beforeEach(() => mockQuery.mockReset());
const silence = () => jest.spyOn(console, 'log').mockImplementation(() => {});

test('a database error returns 500 with an error message instead of an empty 200', async () => {
  const log = silence();
  mockQuery.mockRejectedValueOnce(new Error('connection terminated'));
  const res = response();
  await routes.stop_routes({ params: { stop_id: 'bus_10' } }, res);
  expect(res.status).toHaveBeenCalledWith(500);
  expect(res.json).toHaveBeenCalledWith({ error: 'Database error' });
  log.mockRestore();
});

test('GET /property/:parcel_number returns 404 when the parcel does not exist', async () => {
  mockQuery
    .mockResolvedValueOnce({ rows: [{ name: 'parcel_number', type: 'text' }] }) // column list
    .mockResolvedValueOnce({ rows: [] });
  const res = response();
  await routes.property({ params: { parcel_number: '000000000' } }, res);
  expect(res.status).toHaveBeenCalledWith(404);
  expect(res.json).toHaveBeenCalledWith({ error: 'Property not found' });
});

test('Q7 reads the materialized view and falls back to the original SQL when it is missing', async () => {
  const log = silence();
  const missing = Object.assign(new Error('relation "mv_property_violation_stats" does not exist'), { code: '42P01' });
  const row = { parcel_number: '123456789', violation_count: 9, nearby_stop_count: 2, nearest_stop_meters: 40 };
  mockQuery.mockRejectedValueOnce(missing).mockResolvedValueOnce({ rows: [row] });
  const res = response();
  await routes.high_violation_properties({ query: {} }, res);
  expect(mockQuery.mock.calls[0][0]).toContain('FROM mv_property_violation_stats');
  expect(mockQuery.mock.calls[1][0]).toContain('JOIN violations AS v');
  expect(res.json).toHaveBeenCalledWith([row]);
  log.mockRestore();
});

test('Q9 returns 500 for errors other than a missing view (no fallback)', async () => {
  const log = silence();
  mockQuery.mockRejectedValueOnce(Object.assign(new Error('canceling statement due to statement timeout'), { code: '57014' }));
  const res = response();
  await routes.high_violation_routes({ query: {} }, res);
  expect(mockQuery).toHaveBeenCalledTimes(1);
  expect(mockQuery.mock.calls[0][0]).toContain('FROM mv_route_high_violation_stats');
  expect(res.status).toHaveBeenCalledWith(500);
  log.mockRestore();
});
