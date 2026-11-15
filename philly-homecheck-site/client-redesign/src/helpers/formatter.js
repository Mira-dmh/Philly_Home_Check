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

// GeoJSON Point from properties.gis_point (Q1): [longitude, latitude]
export function getPropertyCoords(property) {
  const coords = property?.gis_point?.coordinates;
  if (Array.isArray(coords) && coords.length >= 2) {
    const lon = Number(coords[0]);
    const lat = Number(coords[1]);
    if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon };
  }
  return null;
}

export function formatDistance(meters) {
  if (meters === null || meters === undefined || meters === '') return '—';
  const n = Number(meters);
  if (!Number.isFinite(n)) return '—';
  if (n < 1000) return `${Math.round(n)} m`;
  return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)} km`;
}

// Bar colors for charts, one per category (same palette as styles.css)
export const CHART_COLORS = ['#3257ea', '#ffc933', '#e8412b', '#0c8c6c', '#8447e0', '#ff7fb6', '#ff8b24', '#45bdf5', '#b5de3c'];
