export function formatCurrency(value) {
  if (value === null || value === undefined) return '—';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value);
}

export function formatNumber(value) {
  if (value === null || value === undefined) return '—';
  return new Intl.NumberFormat('en-US').format(value);
}

export function formatDate(date) {
  if (!date) return '—';
  const dateObj = new Date(Date.parse(date));
  return dateObj.toLocaleString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });
}

// GTFS route_type codes used by SEPTA
const ROUTE_TYPES = { 0: 'Trolley', 1: 'Subway', 2: 'Regional Rail', 3: 'Bus', 11: 'Trackless trolley' };
export function formatRouteType(type) {
  return ROUTE_TYPES[type] ?? `Type ${type}`;
}

// violations.opa_account_num always has 9 digits, but some properties.parcel_number values lost
// their leading zero when the data was loaded (e.g. 33185300). Pad before calling violation routes.
export function formatOpaAccount(parcel) {
  return String(parcel ?? '').trim().padStart(9, '0');
}
