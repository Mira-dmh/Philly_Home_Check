const API_BASE = ""; // Set this to your Express server origin later, e.g. http://localhost:8080
const tabs = document.querySelectorAll('.mode-tab');
const modeFields = document.querySelectorAll('.mode-fields');
const form = document.querySelector('#search-form');
const resultTitle = document.querySelector('#result-title');
const queryChip = document.querySelector('#query-chip');
const results = document.querySelector('#results');
const zip = document.querySelector('#zip');
const minValue = document.querySelector('#min-value');
const maxValue = document.querySelector('#max-value');
const parcel = document.querySelector('#parcel');
const incidentRadius = document.querySelector('#incident-radius');
const stopId = document.querySelector('#stop-id');
const transitRadius = document.querySelector('#transit-radius');

const demoResults = {
  property: [
    ['amber', 'PROPERTY · 19104', '3928 Pine Street', '3 beds · 1.5 baths · Built 1925', '$356,000', 'Parcel 033185300'],
    ['teal', 'PROPERTY · 19104', '4204 Walnut Street', '4 beds · 2 baths · Built 1910', '$498,500', 'Parcel 033185301'],
    ['coral', 'PROPERTY · 19104', '3601 Chestnut Street', '2 beds · 1 bath · Built 1915', '$284,000', 'Parcel 033185302']
  ],
  safety: [
    ['coral', 'INCIDENT CATEGORY', 'Robbery no firearm', '18 incidents within 1 km', '294 m avg.', 'Rank 1'],
    ['amber', 'INCIDENT CATEGORY', 'Aggravated assault', '12 incidents within 1 km', '481 m avg.', 'Rank 2'],
    ['teal', 'INCIDENT CATEGORY', 'Theft from auto', '7 incidents within 1 km', '654 m avg.', 'Rank 3']
  ],
  transit: [
    ['teal', 'SEPTA ROUTE', 'Route 21', 'Walnut Street corridor', '3 nearby stops', 'Bus'],
    ['amber', 'SEPTA ROUTE', 'Route 42', 'Pennsylvania Avenue', '2 nearby stops', 'Bus'],
    ['coral', 'SEPTA ROUTE', 'Trolley 11', 'Darby Transportation Center', '1 nearby stop', 'Trolley']
  ]
};

function currentMode() { return document.querySelector('.mode-tab.active').dataset.mode; }
function renderCards(items) {
  results.innerHTML = items.map(([accent, type, title, meta, value, detail]) => `
    <article class="property-result"><div class="result-accent ${accent}"></div><p class="result-type">${type}</p><h3>${title}</h3><p class="result-meta">${meta}</p><div class="result-bottom"><strong>${value}</strong><span>${detail}</span></div></article>`).join('');
}
function normalizeResults(mode, data) {
  const rows = Array.isArray(data) ? data : (Array.isArray(data?.data) ? data.data : []);
  if (!rows.length || Array.isArray(rows[0])) return rows.length ? rows : demoResults[mode];
  if (mode === 'property') return rows.map((row, index) => [
    ['amber', 'teal', 'coral'][index % 3], `PROPERTY · ${row.zip_code ?? 'PHILADELPHIA'}`,
    row.address_normalized ?? row.parcel_number ?? 'Property record',
    `${row.number_of_bedrooms ?? '—'} beds · ${row.number_of_bathrooms ?? '—'} baths · Built ${row.year_built ?? '—'}`,
    row.market_value == null ? 'Value unavailable' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(row.market_value),
    `Parcel ${row.parcel_number ?? '—'}`
  ]);
  if (mode === 'safety') return rows.map((row, index) => [
    ['coral', 'amber', 'teal'][index % 3], 'INCIDENT CATEGORY', row.offense_category ?? 'Incident category',
    `${row.incident_count ?? 0} incidents within the selected radius`,
    row.avg_distance_meters == null ? 'Distance unavailable' : `${Math.round(row.avg_distance_meters)} m avg.`,
    `Rank ${row.frequency_rank ?? index + 1}`
  ]);
  return rows.map((row, index) => [
    ['teal', 'amber', 'coral'][index % 3], 'SEPTA ROUTE', row.short_name ?? row.route_id ?? 'Route',
    row.long_name ?? 'SEPTA service', row.nearby_stops == null ? 'Route service' : `${row.nearby_stops} nearby stops`,
    row.route_type ?? 'Transit'
  ]);
}
function setMode(mode) {
  tabs.forEach(tab => { const active = tab.dataset.mode === mode; tab.classList.toggle('active', active); tab.setAttribute('aria-selected', active); });
  modeFields.forEach(field => field.classList.toggle('hidden', field.id !== `${mode}-fields`));
  const labels = { property: ['Properties in 19104', 'GET /api/properties'], safety: ['Incidents near Parcel 033185300', 'GET /api/properties/:parcelNumber/nearby-incidents'], transit: ['Routes serving bus_10', 'GET /api/stops/:stopId/routes'] };
  resultTitle.textContent = labels[mode][0]; queryChip.textContent = labels[mode][1]; renderCards(demoResults[mode]);
}
tabs.forEach(tab => tab.addEventListener('click', () => setMode(tab.dataset.mode)));

async function callApi(path, fallback) {
  try {
    const response = await fetch(`${API_BASE}${path}`);
    if (!response.ok) throw new Error('API response was not successful');
    const data = await response.json();
    return Array.isArray(data) && data.length ? data : fallback;
  } catch { return fallback; }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const mode = currentMode();
  const button = form.querySelector('button');
  button.textContent = 'Searching…'; button.disabled = true;
  let path;
  if (mode === 'property') {
    path = `/api/properties?zipCode=${encodeURIComponent(zip.value)}&minValue=${encodeURIComponent(minValue.value)}&maxValue=${encodeURIComponent(maxValue.value)}`;
    resultTitle.textContent = `Properties in ${zip.value}`;
  } else if (mode === 'safety') {
    path = `/api/properties/${encodeURIComponent(parcel.value)}/nearby-incidents?radiusMeters=${encodeURIComponent(incidentRadius.value)}`;
    resultTitle.textContent = `Incidents near Parcel ${parcel.value}`;
  } else {
    path = `/api/stops/${encodeURIComponent(stopId.value)}/routes?radiusMeters=${encodeURIComponent(transitRadius.value)}`;
    resultTitle.textContent = `Routes serving ${stopId.value}`;
  }
  queryChip.textContent = path.split('?')[0];
  const data = await callApi(path, demoResults[mode]);
  renderCards(normalizeResults(mode, data));
  button.innerHTML = 'Run search <span aria-hidden="true">→</span>'; button.disabled = false;
});
