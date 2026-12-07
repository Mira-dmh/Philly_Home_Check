import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CircularProgress } from '@mui/material';

import AddressSearch from '../components/AddressSearch';
import StopSearch from '../components/StopSearch';
import PropertyCard from '../components/PropertyCard';
import { DATA_COVERAGE } from '../components/DataCoverage';
import { SEPTA_COVERAGE_DETAIL } from '../helpers/sources';
import { formatCurrency, formatRouteType } from '../helpers/formatter';
import { API_URL } from '../helpers/api';

const EXAMPLE_HOME = { parcel_number: '251007000', address_normalized: '2612 E SOMERSET ST', zip_code: '19134', parcel_count: 1 };
const EXAMPLE_STOP = { stop_id: 'rail_90005', stop_name: 'Suburban Station', routes: 'AIR, CHE, CHW, CYN, FOX, LAN, MED, NOR, PAO, TRE, WAR, WIL, WTR', route_type: 2 };
const EXAMPLE_ADDRESSES = [
  { parcel_number: EXAMPLE_HOME.parcel_number, label: EXAMPLE_HOME.address_normalized },
  { parcel_number: '886760975', label: '5400 Lindbergh Blvd' },
];

// "What this checks" cards: icon paths are drawn on a 24x24 grid
const CHECKS = [
  {
    theme: 'homes',
    title: 'Value and building',
    text: 'Assessed market value, year built, and property type from the Office of Property Assessment.',
    icon: ['M3 11.5 12 4l9 7.5', 'M5.5 10v9.5h13V10', 'M10 19.5v-5h4v5'],
  },
  {
    theme: 'violations',
    title: 'Code violations',
    text: 'Licenses & Inspections code violations recorded since January 2019, including those still listed as open.',
    icon: ['M7 3h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M14 3v4h4', 'M12 11v4', 'M12 18h.01'],
  },
  {
    theme: 'safety',
    title: 'Crime nearby',
    text: 'Police-reported crime from January 1 to October 16, 2026, within walking distance.',
    icon: ['M12 3l7 3v5c0 4.6-2.9 8.3-7 10-4.1-1.7-7-5.4-7-10V6z', 'M9 12l2 2 4-4'],
  },
  {
    theme: 'transit',
    title: 'Transit access',
    text: 'SEPTA stops within 500 m and the routes that serve them.',
    icon: ['M7 4h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M5 11h14', 'M8 17v2.5', 'M16 17v2.5', 'M8.5 14h.01', 'M15.5 14h.01'],
  },
];

const LOOKUPS = [
  { to: '/safety', theme: 'safety', title: 'Safety', text: 'Police reports by type, January 1 to October 16, 2026.' },
  { to: '/violations', theme: 'violations', title: 'Code violations', text: 'Open L&I records at an address, and properties with many violations near transit.' },
  { to: '/transit', theme: 'transit', title: 'Transit', text: 'Routes at a SEPTA stop, and routes that pass properties with high violation counts.' },
  { to: '/compare', theme: 'compare', title: 'Compare', text: 'Two addresses side by side on value, violations, nearby crime, and transit.' },
];

const getJson = (path) => fetch(`${API_URL}${path}`)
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
    <main id="top" className="home-page">
      {selectedParcel && <PropertyCard parcelNumber={selectedParcel} handleClose={() => setSelectedParcel(null)} />}

      <section className="home-hero">
        <img
          className="home-hero-img"
          src="/images/philadelphia-rowhouses.jpg"
          alt="Brick rowhouses on the 1400 block of Christian Street in Philadelphia, in daylight"
          width="1920"
          height="921"
        />
        <div className="site-wrap home-hero-inner">
          <div className="home-hero-copy">
            <p className="eyebrow">Philadelphia open data, one address at a time</p>
            <h1>Look up a <em>Philadelphia</em> property</h1>
            <p className="lede">Enter an address to see the city’s assessed value, L&amp;I code-violation history, police-reported crime nearby, and SEPTA stops.</p>

            <form className="hero-search" onSubmit={openReport}>
              <AddressSearch label="Address" value={heroHome} placeholder={`e.g. ${EXAMPLE_HOME.address_normalized}`}
                onChange={(option) => { setHeroHome(option); if (option) navigate(`/properties/${encodeURIComponent(option.parcel_number)}`); }} />
              <button className="button button-primary search-button" type="submit" disabled={!heroHome}>Open report</button>
            </form>
            <p className="example-links">
              Try an example:
              {EXAMPLE_ADDRESSES.map(ex => (
                <Link key={ex.parcel_number} to={`/properties/${encodeURIComponent(ex.parcel_number)}`}>{ex.label}</Link>
              ))}
            </p>
          </div>
          <p className="hero-credit">
            Brick rowhouses on the 1400 block of Christian Street, Philadelphia, December 2021. Photograph: Nolabob (cropped),{' '}
            <a href="https://commons.wikimedia.org/wiki/File:Row_homes_on_Christian_Street.jpg" target="_blank" rel="noopener noreferrer">Wikimedia Commons, CC BY-SA 4.0</a>.
          </p>
        </div>
      </section>

      <div className="page home-body">
        <section className="home-stats" aria-label="Data coverage">
          {DATA_COVERAGE.map(d => {
            const [count, ...unit] = d.detail.split(' ');
            return (
              <div className="stat" key={d.name} title={d.name === 'Transit' ? SEPTA_COVERAGE_DETAIL : undefined}>
                <span className="stat-label">{d.name}</span>
                <span className="stat-value">{count}<span className="stat-unit">{unit.join(' ')}</span></span>
                <span className="stat-note">{d.coverage}</span>
              </div>
            );
          })}
        </section>

        <section className="home-section" aria-labelledby="checks-title">
          <div className="section-title">
            <p className="eyebrow">In every report</p>
            <h2 id="checks-title">What this checks</h2>
          </div>
          <div className="card-grid">
            {CHECKS.map(c => (
              <article className={`feature-card theme-${c.theme}`} key={c.title}>
                <div className="feature-icon" aria-hidden="true">
                  <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    {c.icon.map(d => <path key={d} d={d} />)}
                  </svg>
                </div>
                <div className="feature-text">
                  <h3>{c.title}</h3>
                  <p>{c.text}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="home-section" id="explore" aria-labelledby="explore-title">
          <div className="section-title">
            <p className="eyebrow">Quick search</p>
            <h2 id="explore-title">Search by ZIP and price, crime near an address, or routes at a stop</h2>
            <p>Prices are the city’s assessed market values, not listing prices or rents.</p>
          </div>
          <div className={`explorer theme-${mode === 'property' ? 'homes' : mode}`}>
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
          </div>
        </section>

        <section className="home-section" aria-labelledby="more-title">
          <div className="section-title">
            <p className="eyebrow">Beyond one address</p>
            <h2 id="more-title">More lookups</h2>
          </div>
          <div className="card-grid">
            {LOOKUPS.map(l => (
              <Link className={`link-card theme-${l.theme}`} to={l.to} key={l.to}>
                <h3>{l.title}<span className="arrow" aria-hidden="true">→</span></h3>
                <p>{l.text}</p>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
