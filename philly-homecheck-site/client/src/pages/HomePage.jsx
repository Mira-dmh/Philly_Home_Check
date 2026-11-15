import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CircularProgress } from '@mui/material';

import AddressSearch from '../components/AddressSearch';
import StopSearch from '../components/StopSearch';
import PropertyCard from '../components/PropertyCard';
import { DATA_COVERAGE } from '../components/DataCoverage';
import { SEPTA_COVERAGE_DETAIL } from '../helpers/sources';
import { formatCurrency, formatRouteType } from '../helpers/formatter';
import config from '../config.json';

const EXAMPLE_HOME = { parcel_number: '33185300', address_normalized: '912 S 58TH ST', zip_code: '19143', parcel_count: 1 };
const EXAMPLE_STOP = { stop_id: 'rail_90005', stop_name: 'Suburban Station', routes: 'AIR, CHE, CHW, CYN, FOX, LAN, MED, NOR, PAO, TRE, WAR, WIL, WTR', route_type: 2 };
const EXAMPLE_ADDRESSES = [
  { parcel_number: '33185300', label: '912 S 58th St' },
  { parcel_number: '886760975', label: '5400 Lindbergh Blvd' },
];

const getJson = (path) => fetch(`http://${config.server_host}:${config.server_port}${path}`)
  .then(res => res.json().then(body => {
    if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`);
    return body;
  }));

// Home page. Users search by address (auxiliary route /search_properties) or SEPTA stop name
// (/search_stops); the explorer then calls Q2 (homes by ZIP and price), Q6 (crime near a home)
// and Q8 (routes at a stop) with the parcel number / stop ID behind the selected option.
export default function HomePage() {
  const navigate = useNavigate();
  const [heroHome, setHeroHome] = useState(null);

  const [mode, setMode] = useState('property');
  const [zip, setZip] = useState('19104');
  const [minValue, setMinValue] = useState('150000');
  const [maxValue, setMaxValue] = useState('700000');
  const [home, setHome] = useState(EXAMPLE_HOME);
  const [radius, setRadius] = useState('1000');
  const [stop, setStop] = useState(EXAMPLE_STOP);

  const [cards, setCards] = useState([]);
  const [title, setTitle] = useState('Choose a search and press Search.');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selectedParcel, setSelectedParcel] = useState(null);

  const changeMode = (m) => { setMode(m); setCards([]); setError(null); setTitle('Choose a search and press Search.'); };

  const openReport = (e) => {
    e.preventDefault();
    if (heroHome) navigate(`/properties/${encodeURIComponent(heroHome.parcel_number)}`);
  };

  const search = async (e) => {
    e.preventDefault();
    setError(null);
    if (mode === 'safety' && !home) { setError('Choose an address from the list first.'); return; }
    if (mode === 'transit' && !stop) { setError('Choose a stop or station from the list first.'); return; }
    setLoading(true);
    try {
      if (mode === 'property') {
        const rows = await getJson(`/properties?zip_code=${encodeURIComponent(zip)}&min_value=${encodeURIComponent(minValue)}&max_value=${encodeURIComponent(maxValue)}&page=1&page_size=6`);
        setTitle(rows.length ? `Highest-valued homes in ${zip} between ${formatCurrency(Number(minValue))} and ${formatCurrency(Number(maxValue))}` : `No homes found in ${zip} in that price range`);
        setCards(rows.map((r) => ({
          key: r.parcel_number,
          cells: [r.address_normalized, `${r.number_of_bedrooms ?? '—'} beds · ${r.number_of_bathrooms ?? '—'} baths`, formatCurrency(r.market_value)],
          onClick: () => setSelectedParcel(r.parcel_number),
        })));
      } else if (mode === 'safety') {
        const rows = await getJson(`/nearby_incidents/${encodeURIComponent(home.parcel_number)}?radius_meters=${radius}`);
        const km = radius === '1000' ? '1 km' : radius === '2000' ? '2 km' : '500 m';
        setTitle(rows.length ? `Most common reported crimes within ${km} of ${home.address_normalized} (2026)` : `No reported crimes within ${km} of ${home.address_normalized}`);
        setCards(rows.slice(0, 6).map((r) => ({
          key: r.offense_category,
          cells: [`#${r.frequency_rank} ${r.offense_category}`, `${r.incident_count} reports`, `${r.avg_distance_meters} m average distance`],
          onClick: () => navigate(`/properties/${encodeURIComponent(home.parcel_number)}`),
        })));
      } else {
        const rows = await getJson(`/stop_routes/${encodeURIComponent(stop.stop_id)}`);
        setTitle(rows.length ? `${rows.length} route${rows.length > 1 ? 's' : ''} at ${stop.stop_name}` : `No routes listed for ${stop.stop_name}`);
        setCards(rows.map((r) => ({
          key: `${r.short_name}-${r.long_name}`,
          cells: [`Route ${r.short_name ?? '—'}`, r.long_name, formatRouteType(r.route_type)],
        })));
      }
    } catch (err) {
      setError(err.message);
      setCards([]);
    } finally {
      setLoading(false);
    }
  };

  const resultHeaders = mode === 'property'
    ? ['Address', 'Size', 'Assessed value']
    : mode === 'safety'
      ? ['Type of crime', 'Reports', 'Average distance']
      : ['Route', 'Name', 'Type'];

  return (
    <main id="top" className="page home-page">
      {selectedParcel && <PropertyCard parcelNumber={selectedParcel} handleClose={() => setSelectedParcel(null)} />}

      <div className="home-top">
        <div className="home-intro">
          <h1>Look up a Philadelphia property</h1>
          <p className="lede">Enter an address to see the city’s assessed value, L&amp;I code-violation history, police-reported crime nearby, and SEPTA stops.</p>

          <form className="hero-search" onSubmit={openReport}>
            <AddressSearch label="Address" value={heroHome} placeholder="e.g. 912 S 58th St"
              onChange={(option) => { setHeroHome(option); if (option) navigate(`/properties/${encodeURIComponent(option.parcel_number)}`); }} />
            <button className="button button-primary search-button" type="submit" disabled={!heroHome}>Open report</button>
          </form>
          <p className="example-links">
            Examples:{' '}
            {EXAMPLE_ADDRESSES.map((ex, i) => (
              <span key={ex.parcel_number}>
                {i > 0 && ', '}
                <Link to={`/properties/${encodeURIComponent(ex.parcel_number)}`}>{ex.label}</Link>
              </span>
            ))}
          </p>
        </div>
        <figure className="home-photo">
          <img
            src="/images/philadelphia-rowhouses.jpg"
            alt="Brick rowhouses on the 1400 block of Christian Street in Philadelphia, in daylight"
            width="1920"
            height="921"
          />
          <figcaption>
            Brick rowhouses on the 1400 block of Christian Street, Philadelphia, December 2021. Photograph: Nolabob (cropped),{' '}
            <a href="https://commons.wikimedia.org/wiki/File:Row_homes_on_Christian_Street.jpg" target="_blank" rel="noopener noreferrer">Wikimedia Commons, CC BY-SA 4.0</a>.
          </figcaption>
        </figure>
      </div>

      <div className="home-panels">
        <section>
          <h2>What this checks</h2>
          <ul className="plain-list">
            <li>Assessed market value, year built, and property type from the Office of Property Assessment</li>
            <li>Licenses &amp; Inspections code violations recorded since January 2019, including those still listed as open</li>
            <li>Police-reported crime from January 1 to October 16, 2026, within walking distance</li>
            <li>SEPTA stops within 500 m and the routes that serve them</li>
          </ul>
        </section>
        <section aria-labelledby="more-title">
          <h2 id="more-title">More lookups</h2>
          <ul className="link-list">
            <li><Link to="/safety">Safety</Link> — police reports by type, January 1 to October 16, 2026</li>
            <li><Link to="/violations">Code violations</Link> — open L&amp;I records at an address, and properties with many violations near transit</li>
            <li><Link to="/transit">Transit</Link> — routes at a SEPTA stop, and routes that pass properties with high violation counts</li>
            <li><Link to="/compare">Compare</Link> — two addresses side by side on value, violations, nearby crime, and transit</li>
          </ul>
        </section>
        <section className="home-coverage" aria-labelledby="coverage-title">
          <h2 id="coverage-title">Data coverage</h2>
          <table className="plain-table">
            <thead>
              <tr>
                <th scope="col">Dataset</th>
                <th scope="col">Coverage</th>
                <th scope="col">Records</th>
              </tr>
            </thead>
            <tbody>
              {DATA_COVERAGE.map(d => (
                <tr key={d.name}>
                  <th scope="row">{d.name}</th>
                  <td title={d.name === 'Transit' ? SEPTA_COVERAGE_DETAIL : undefined}>{d.coverage}</td>
                  <td className="tabular">{d.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="coverage-note">{SEPTA_COVERAGE_DETAIL}</p>
        </section>
      </div>

      <section className="explorer" id="explore" aria-labelledby="explore-title">
        <h2 id="explore-title">Search by ZIP and price, crime near an address, or routes at a stop</h2>
        <p>Prices are the city’s assessed market values, not listing prices or rents.</p>

        <div className="mode-tabs" role="tablist" aria-label="Search modes">
          {[['property', 'Homes in a ZIP code'], ['safety', 'Crime near an address'], ['transit', 'Routes at a stop']].map(([m, label]) => (
            <button key={m} className={`mode-tab${mode === m ? ' active' : ''}`} role="tab" aria-selected={mode === m} onClick={() => changeMode(m)}>{label}</button>
          ))}
        </div>

        <form className="search-panel" onSubmit={search}>
          {mode === 'property' && (
            <div className="fields mode-fields">
              <label>ZIP code<input value={zip} onChange={e => setZip(e.target.value)} inputMode="numeric" maxLength={5} /></label>
              <label>Lowest assessed value ($)<input value={minValue} onChange={e => setMinValue(e.target.value)} inputMode="numeric" /></label>
              <label>Highest assessed value ($)<input value={maxValue} onChange={e => setMaxValue(e.target.value)} inputMode="numeric" /></label>
            </div>
          )}
          {mode === 'safety' && (
            <div className="fields mode-fields">
              <AddressSearch label="Address" value={home} onChange={setHome} />
              <label style={{ flex: '0 0 170px' }}>Distance
                <select value={radius} onChange={e => setRadius(e.target.value)}>
                  <option value="500">Within 500 m</option><option value="1000">Within 1 km</option><option value="2000">Within 2 km</option>
                </select>
              </label>
            </div>
          )}
          {mode === 'transit' && (
            <div className="fields mode-fields">
              <StopSearch label="SEPTA stop or station" value={stop} onChange={setStop} />
            </div>
          )}
          <button className="button button-primary search-button" type="submit" disabled={loading}>
            {loading ? 'Searching…' : 'Search'}
          </button>
        </form>

        <div className="result-area" aria-live="polite">
          <p className="result-topline">{title}</p>
          {loading && <p className="demo-note"><CircularProgress size={16} /> Looking that up…</p>}
          {error && <p className="error-note">{error}</p>}
          {!loading && !error && cards.length > 0 && (
            <table className="plain-table">
              <thead>
                <tr>{resultHeaders.map(h => <th key={h} scope="col">{h}</th>)}</tr>
              </thead>
              <tbody>
                {cards.map(c => (
                  <tr key={c.key} className={c.onClick ? 'clickable' : undefined} onClick={c.onClick}>
                    {c.cells.map((cell, i) => <td key={i} className={i === c.cells.length - 1 ? 'tabular' : undefined}>{cell}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

    </main>
  );
}
