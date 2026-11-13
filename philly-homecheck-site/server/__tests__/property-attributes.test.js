const mockQuery = jest.fn();
jest.mock('pg', () => ({
  types: { setTypeParser: jest.fn() },
  Pool: jest.fn(() => ({ query: mockQuery, connect: jest.fn() })),
}));
jest.mock('../config.json', () => ({}), { virtual: true });
const { properties, property } = require('../routes');
const response = () => ({ json: jest.fn(), status: jest.fn().mockReturnThis() });

test('property endpoints select every actual column, serialize geography, and preserve missing values', async () => {
  const fs = require('fs');
  const schema = fs.readFileSync(require('path').join(__dirname, '../../../SQL/01_schema.sql'), 'utf8');
  const columns = schema.split('CREATE TABLE properties (')[1].split(');')[0]
    .split('\n').map(line => line.trim()).filter(Boolean)
    .map(line => ({ name: line.split(/\s/)[0], type: line.includes('GEOGRAPHY') ? 'geography' : 'text' }));
  const row = Object.fromEntries(columns.map(({ name }) => [name, null]));
  Object.assign(row, { parcel_number: '123456789', address_normalized: '123 TEST ST', market_value: 200000 });
  mockQuery.mockResolvedValueOnce({ rows: columns }).mockResolvedValueOnce({ rows: [row] });
  const res = response();
  await properties({ query: { zip_code: '19104', min_value: '100000', max_value: '300000', page: '2', page_size: '5' } }, res);
  const [sql, params] = mockQuery.mock.calls[1];
  columns.forEach(({ name }) => expect(sql).toContain(`"${name}"`));
  expect(sql).toContain('ST_AsGeoJSON("geom"::geometry)::json AS "geom"');
  expect(sql).toContain('ORDER BY market_value DESC NULLS LAST');
  expect(params).toEqual(['19104', '100000', '300000', 5, 5]);
  expect(res.json).toHaveBeenCalledWith([row]);
  expect(row.number_of_bedrooms).toBeNull();
  expect(row.number_of_bathrooms).toBeNull();
  expect(row.geom).toBeNull();

  const located = { ...row, geom: { type: 'Point', coordinates: [-75.2, 39.9] } };
  mockQuery.mockResolvedValueOnce({ rows: [located] });
  const detail = response();
  await property({ params: { parcel_number: row.parcel_number } }, detail);
  expect(mockQuery.mock.calls[2][1]).toEqual([row.parcel_number]);
  expect(detail.json).toHaveBeenCalledWith(located);
});

test('legacy spatial and area names are read from the connected PostgreSQL table', async () => {
  jest.resetModules();
  mockQuery.mockReset();
  const legacy = require('../routes');
  mockQuery.mockResolvedValueOnce({ rows: [
    { name: 'parcel_number', type: 'varchar' },
    { name: 'total_area', type: 'numeric' },
    { name: 'gis_point', type: 'geometry' },
  ] }).mockResolvedValueOnce({ rows: [] });
  await legacy.properties({ query: {} }, response());
  const [sql] = mockQuery.mock.calls[1];
  expect(sql).toContain('"total_area"');
  expect(sql).toContain('ST_AsGeoJSON("gis_point"::geometry)::json AS "gis_point"');
  expect(sql).not.toContain('total_livable_area');
});
