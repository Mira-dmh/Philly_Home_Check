// Input validation helpers shared by routes.js and orm_routes.js.
// Every helper is a pure function (no database, no Express), so they are unit-tested in
// __tests__/validation.test.js. A route that gets a bad value answers 400 { error } before it
// touches the database; a bad value must never surface as a 500.

// Express gives a query value as a string, an array (?a=1&a=2), an object (?a[b]=1) or undefined.
// Returns the string, undefined when the parameter is absent, or null when it has the wrong shape.
const queryString = (value) => {
  if (value === undefined) return undefined;
  return typeof value === 'string' ? value : null;
};

// Strict YYYY-MM-DD that is also a real calendar date: 2026-02-29 and 2026-13-45 are rejected, which a
// regular expression alone would accept and PostgreSQL would then reject with an error (a 500).
// Returns the same string when it is valid, otherwise null. Years 1000-9999 only.
const parseIsoDate = (value) => {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < 1000) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  const real = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return real ? value : null;
};

// Plain decimal number such as 150000, -3, 2.5 or .5. Rejects '', ' ', 'abc', '1e3', '0x10',
// 'Infinity', 'NaN' and arrays, all of which Number() would accept or PostgreSQL would reject.
const isNumber = (value) => (typeof value === 'string' && /^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(value))
  || (typeof value === 'number' && Number.isFinite(value));

// page is 1-indexed, 1..MAX_PAGE; page_size is 1..MAX_PAGE_SIZE (default 10). Without page every row is
// returned (the clients' lazy tables always send both). Returns { page: null } when no paging was
// requested, { page, pageSize }, or { error } with a message for the 400 response.
const MAX_PAGE = 1000000;
const MAX_PAGE_SIZE = 1000;
const parsePagination = (query) => {
  const rawPage = queryString(query.page);
  const rawSize = queryString(query.page_size);
  if (rawPage === null || rawSize === null) return { error: 'page and page_size must be single values' };
  let pageSize = 10;
  if (rawSize !== undefined) {
    if (!/^\d+$/.test(rawSize) || Number(rawSize) < 1 || Number(rawSize) > MAX_PAGE_SIZE) {
      return { error: `page_size must be an integer between 1 and ${MAX_PAGE_SIZE}` };
    }
    pageSize = Number(rawSize);
  }
  if (rawPage === undefined) return { page: null, pageSize };
  if (!/^\d+$/.test(rawPage) || Number(rawPage) < 1 || Number(rawPage) > MAX_PAGE) {
    return { error: `page must be an integer between 1 and ${MAX_PAGE}` };
  }
  return { page: Number(rawPage), pageSize };
};

module.exports = { queryString, parseIsoDate, isNumber, parsePagination, MAX_PAGE, MAX_PAGE_SIZE };
