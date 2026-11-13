// Checks (without the database) that the Q11 SQL in routes.js is the same query as the
// commented copy in queries/q11_compare_properties.sql, and that values are passed as placeholders.
const mockQuery = jest.fn();
jest.mock('pg', () => ({
  types: { setTypeParser: jest.fn() },
  Pool: jest.fn(() => ({ query: mockQuery, connect: jest.fn() })),
}));
jest.mock('../config.json', () => ({}), { virtual: true });
const fs = require('fs');
const path = require('path');
const { compare_properties } = require('../routes');

const normalize = (sql) => sql.split('\n')
  .map(line => line.replace(/--.*$/, '').trim())
  .filter(Boolean).join(' ').replace(/;\s*$/, '');

test('Q11 in routes.js matches queries/q11_compare_properties.sql and is parameterized', async () => {
  mockQuery.mockResolvedValueOnce({ rows: [{ side: 'A' }, { side: 'B' }] });
  const res = { json: jest.fn(), status: jest.fn().mockReturnThis() };
  await compare_properties({ query: { parcel_a: ' 886760975 ', parcel_b: "1' OR '1'='1" } }, res);
  const [sql, params] = mockQuery.mock.calls[0];
  const file = fs.readFileSync(path.join(__dirname, '../queries/q11_compare_properties.sql'), 'utf8');
  expect(normalize(sql)).toEqual(normalize(file));
  expect(params).toEqual(['886760975', "1' OR '1'='1"]);
  expect(sql).not.toContain('886760975');
  expect(res.json).toHaveBeenCalledWith([{ side: 'A' }, { side: 'B' }]);
});
