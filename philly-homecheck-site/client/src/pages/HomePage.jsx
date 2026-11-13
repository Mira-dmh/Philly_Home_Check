import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CircularProgress } from '@mui/material';

import AddressSearch from '../components/AddressSearch';
import StopSearch from '../components/StopSearch';
import PropertyCard from '../components/PropertyCard';
import { formatCurrency, formatRouteType } from '../helpers/formatter';
import config from '../config.json';

const ACCENTS = ['amber', 'teal', 'coral'];

// Example values that return data, so the page works before the user types anything
const EXAMPLE_HOME = { parcel_number: '33185300', address_normalized: '912 S 58TH ST', zip_code: '19143', parcel_count: 1 };
const EXAMPLE_STOP = { stop_id: 'rail_90005', stop_name: 'Suburban Station', routes: 'AIR, CHE, CHW, CYN, FOX, LAN, MED, NOR, PAO, TRE, WAR, WIL, WTR', route_type: 2 };

// fetch a route of our API server and parse the JSON (throws on 4xx/5xx so we can show the error)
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
  const [title, setTitle] = useState('Pick what you want to know, then press Search');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selectedParcel, setSelectedParcel] = useState(null);

  const changeMode = (m) => { setMode(m); setCards([]); setError(null); setTitle('Pick what you want to know, then press Search'); };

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
        // Q2
        const rows = await getJson(`/properties?zip_code=${encodeURIComponent(zip)}&min_value=${encodeURIComponent(minValue)}&max_value=${encodeURIComponent(maxValue)}&page=1&page_size=6`);
        setTitle(rows.length ? `Highest-valued homes in ${zip} between ${formatCurrency(Number(minValue))} and ${formatCurrency(Number(maxValue))}` : `No homes found in ${zip} in that price range`);
        setCards(rows.map((r, i) => ({
          key: r.parcel_number, accent: ACCENTS[i % 3], type: `HOME · ${zip}`, title: r.address_normalized,
          meta: `${r.number_of_bedrooms ?? '—'} beds · ${r.number_of_bathrooms ?? '—'} baths`,
          value: formatCurrency(r.market_value), detail: 'Assessed value',
          onClick: () => setSelectedParcel(r.parcel_number),
        })));
      } else if (mode === 'safety') {
        // Q6
        const rows = await getJson(`/nearby_incidents/${encodeURIComponent(home.parcel_number)}?radius_meters=${radius}`);
        const km = radius === '1000' ? '1 km' : radius === '2000' ? '2 km' : '500 m';
        setTitle(rows.length ? `Most common reported crimes within ${km} of ${home.address_normalized} (2026)` : `No reported crimes within ${km} of ${home.address_normalized}`);
        setCards(rows.slice(0, 6).map((r, i) => ({
          key: r.offense_category, accent: ['coral', 'amber', 'teal'][i % 3], type: `#${r.frequency_rank} MOST COMMON`, title: r.offense_category,
          meta: `${r.incident_count} reports within ${km}`, value: `${r.avg_distance_meters} m away on average`, detail: '',
          onClick: () => navigate(`/properties/${encodeURIComponent(home.parcel_number)}`),
        })));
      } else {
        // Q8
        const rows = await getJson(`/stop_routes/${encodeURIComponent(stop.stop_id)}`);
        setTitle(rows.length ? `${rows.length} route${rows.length > 1 ? 's' : ''} stop at ${stop.stop_name}` : `No routes listed for ${stop.stop_name}`);
        setCards(rows.map((r, i) => ({
          key: `${r.short_name}-${r.long_name}`, accent: ['teal', 'amber', 'coral'][i % 3], type: formatRouteType(r.route_type).toUpperCase(), title: `Route ${r.short_name ?? '—'}`,
          meta: r.long_name, value: formatRouteType(r.route_type), detail: '',
        })));
      }
    } catch (err) {
      setError(err.message);
      setCards([]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main id="top">
      {selectedParcel && <PropertyCard parcelNumber={selectedParcel} handleClose={() => setSelectedParcel(null)} />}
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">For Philadelphia home buyers and renters</p>
          <h1>See a home in the <em>fuller</em> picture.</h1>
          <p className="lede">Type an address to see its assessed value, code violations, crime nearby, and the SEPTA stops around it, all in one place.</p>
          <form className="hero-search" onSubmit={openReport}>
            <AddressSearch label="Search an address" value={heroHome} placeholder="e.g. 912 S 58th St"
              onChange={(option) => { setHeroHome(option); if (option) navigate(`/properties/${encodeURIComponent(option.parcel_number)}`); }} />
            <button className="button button-primary search-button" type="submit" disabled={!heroHome}>Check this home <span aria-hidden="true">→</span></button>
          </form>
          <div className="hero-links">
            <a href="#explore">Browse homes by ZIP and price</a>
            <a href="#insights">See citywide patterns</a>
          </div>
          <dl className="hero-stats" aria-label="Project data coverage">
            <div><dt>583K</dt><dd>Philadelphia properties</dd></div>
            <div><dt>2019–26</dt><dd>code violation history</dd></div>
            <div><dt>14K</dt><dd>SEPTA stops</dd></div>
          </dl>
        </div>
        <div className="hero-graphic" aria-label="Stylized map of Philadelphia data points">
          <div className="map-label label-west">West Philly</div>
          <div className="map-label label-center">Center City</div>
          <div className="map-label label-north">North Philly</div>
          <span className="district d1"></span><span className="district d2"></span><span className="district d3"></span><span className="district d4"></span><span className="district d5"></span>
          <span className="route route-a"></span><span className="route route-b"></span><span className="route route-c"></span>
          <span className="pin p1"></span><span className="pin p2"></span><span className="pin p3"></span><span className="pin p4"></span><span className="pin p5"></span><span className="pin p6"></span>
          <div className="map-card"><span className="pulse"></span><strong>1 km</strong><small>crime check radius</small></div>
        </div>
      </section>

      <section className="explorer" id="explore" aria-labelledby="explore-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Explore</p>
            <h2 id="explore-title">Start with the question you have.</h2>
          </div>
          <p>Find homes in your budget, check how safe a block is, or see which buses and trains stop nearby.</p>
        </div>

        <div className="explorer-shell">
          <div className="mode-tabs" role="tablist" aria-label="Search modes">
            {[['property', 'Homes in my budget'], ['safety', 'Crime near an address'], ['transit', 'Routes at a stop']].map(([m, label]) => (
              <button key={m} className={`mode-tab${mode === m ? ' active' : ''}`} role="tab" aria-selected={mode === m} onClick={() => changeMode(m)}>{label}</button>
            ))}
          </div>

          <form className="search-panel" onSubmit={search}>
            {mode === 'property' && (
              <div className="fields mode-fields">
                <label>ZIP code<input value={zip} onChange={e => setZip(e.target.value)} inputMode="numeric" maxLength={5} /></label>
                <label>Lowest price ($)<input value={minValue} onChange={e => setMinValue(e.target.value)} inputMode="numeric" /></label>
                <label>Highest price ($)<input value={maxValue} onChange={e => setMaxValue(e.target.value)} inputMode="numeric" /></label>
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
              {loading ? 'Searching…' : <>Search <span aria-hidden="true">→</span></>}
            </button>
          </form>

          <div className="result-area" aria-live="polite">
            <div className="result-topline">
              <p>{title}</p>
            </div>
            {loading && <p className="demo-note"><CircularProgress size={18} /> Looking that up…</p>}
            {error && <p className="error-note">{error}</p>}
            {!loading && !error && (cards.length
              ? <div className="result-grid">{cards.map(c => (
                  <article key={c.key} className={`property-result${c.onClick ? ' clickable' : ''}`} onClick={c.onClick}>
                    <div className={`result-accent ${c.accent}`}></div>
                    <p className="result-type">{c.type}</p>
                    <h3>{c.title}</h3>
                    <p className="result-meta">{c.meta}</p>
                    <div className="result-bottom"><strong>{c.value}</strong><span>{c.detail}</span></div>
                  </article>
                ))}</div>
              : <p className="demo-note">Prices are the city’s assessed market values, not listing prices or rents.</p>)}
          </div>
        </div>
      </section>

      <section id="insights" className="insights" aria-labelledby="insights-title">
        <div className="section-heading dark-heading">
          <div>
            <p className="eyebrow">Citywide patterns</p>
            <h2 id="insights-title">Patterns, not just records.</h2>
          </div>
          <p>Compare one home with the rest of the city, and see where problems and transit overlap.</p>
        </div>
        <div className="insight-grid">
          <Link to="/properties/33185300" className="insight-card tall-card"><span className="card-number">Property report</span><h3>How fast are problems fixed?</h3><p>See each kind of code violation at an address and whether it gets resolved faster or slower than the city average.</p><span className="route-tag">Example: 912 S 58th St</span></Link>
          <Link to="/safety" className="insight-card"><span className="card-number">Safety</span><h3>Crime trends</h3><p>Reported crimes by type in 2026, and the most common ones near any address.</p><span className="route-tag">Open safety</span></Link>
          <Link to="/transit" className="insight-card"><span className="card-number">Transit</span><h3>Buses and trains</h3><p>Find the routes at any stop or station, and which routes pass the most problem properties.</p><span className="route-tag">Open transit</span></Link>
          <Link to="/violations" className="insight-card"><span className="card-number">Code violations</span><h3>Unresolved problems</h3><p>Open code violations at an address, and the buildings with the most violations near transit.</p><span className="route-tag">Open violations</span></Link>
        </div>
      </section>

      <section id="data" className="data-section">
        <p className="eyebrow">What we connect</p>
        <h2>One address, four perspectives.</h2>
        <div className="data-flow">
          <div className="flow-node primary-node"><span>01</span><strong>Property</strong><small>address · assessed value · year built</small></div>
          <div className="flow-line"></div>
          <div className="flow-node"><span>02</span><strong>Code violations</strong><small>type · status · time to resolve</small></div>
          <div className="flow-node"><span>03</span><strong>Crime</strong><small>type · date · distance</small></div>
          <div className="flow-node"><span>04</span><strong>SEPTA</strong><small>stops · routes · distance</small></div>
        </div>
      </section>
    </main>
  );
}
