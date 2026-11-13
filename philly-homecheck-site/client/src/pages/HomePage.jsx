import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CircularProgress } from '@mui/material';

import PropertyCard from '../components/PropertyCard';
import { formatCurrency, formatRouteType } from '../helpers/formatter';
import config from '../config.json';

const ACCENTS = ['amber', 'teal', 'coral'];

// fetch a route of our API server and parse the JSON (throws on 4xx/5xx so we can show the error)
const getJson = (path) => fetch(`http://${config.server_host}:${config.server_port}${path}`)
  .then(res => res.json().then(body => {
    if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`);
    return body;
  }));

// Home page: the original landing page, with the explorer now wired to the live API
// (Q2 property search, Q6 nearby incidents, Q8 routes serving a stop).
export default function HomePage() {
  const [mode, setMode] = useState('property');
  const [zip, setZip] = useState('19104');
  const [minValue, setMinValue] = useState('150000');
  const [maxValue, setMaxValue] = useState('700000');
  const [parcel, setParcel] = useState('33185300');
  const [radius, setRadius] = useState('1000');
  const [stopId, setStopId] = useState('bus_10');

  const [cards, setCards] = useState([]);
  const [title, setTitle] = useState('Run a search to see live results');
  const [route, setRoute] = useState('GET /properties');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selectedParcel, setSelectedParcel] = useState(null);

  const routes = {
    property: 'GET /properties',
    safety: 'GET /nearby_incidents/:parcel_number',
    transit: 'GET /stop_routes/:stop_id',
  };

  const changeMode = (m) => { setMode(m); setRoute(routes[m]); setCards([]); setError(null); setTitle('Run a search to see live results'); };

  const search = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (mode === 'property') {
        const rows = await getJson(`/properties?zip_code=${encodeURIComponent(zip)}&min_value=${encodeURIComponent(minValue)}&max_value=${encodeURIComponent(maxValue)}&page=1&page_size=6`);
        setTitle(`Top properties in ${zip}`);
        setCards(rows.map((r, i) => ({
          key: r.parcel_number, accent: ACCENTS[i % 3], type: `PROPERTY · ${zip}`, title: r.address_normalized,
          meta: `${r.number_of_bedrooms ?? '—'} beds · ${r.number_of_bathrooms ?? '—'} baths`,
          value: formatCurrency(r.market_value), detail: `Parcel ${r.parcel_number}`,
          onClick: () => setSelectedParcel(r.parcel_number),
        })));
      } else if (mode === 'safety') {
        const rows = await getJson(`/nearby_incidents/${encodeURIComponent(parcel)}?radius_meters=${radius}`);
        setTitle(`Incidents within ${radius} m of parcel ${parcel}`);
        setCards(rows.slice(0, 6).map((r, i) => ({
          key: r.offense_category, accent: ['coral', 'amber', 'teal'][i % 3], type: 'INCIDENT CATEGORY', title: r.offense_category,
          meta: `${r.incident_count} incidents within ${radius} m`, value: `${r.avg_distance_meters} m avg.`, detail: `Rank ${r.frequency_rank}`,
        })));
      } else {
        const rows = await getJson(`/stop_routes/${encodeURIComponent(stopId)}`);
        setTitle(rows[0] ? `Routes serving ${rows[0].stop_name}` : `Routes serving ${stopId}`);
        setCards(rows.map((r, i) => ({
          key: `${r.short_name}-${r.long_name}`, accent: ['teal', 'amber', 'coral'][i % 3], type: 'SEPTA ROUTE', title: `Route ${r.short_name ?? '—'}`,
          meta: r.long_name, value: formatRouteType(r.route_type), detail: r.stop_id,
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
          <p className="eyebrow">Philadelphia data explorer</p>
          <h1>See a property in the <em>fuller</em> picture.</h1>
          <p className="lede">Connect property records with code violations, nearby incidents, and SEPTA access in one clear place.</p>
          <div className="hero-actions">
            <a className="button button-primary" href="#explore">Explore properties <span aria-hidden="true">→</span></a>
            <a className="button button-secondary" href="#insights">View city patterns</a>
          </div>
          <dl className="hero-stats" aria-label="Project data coverage">
            <div><dt>4</dt><dd>connected datasets</dd></div>
            <div><dt>10</dt><dd>query experiences</dd></div>
            <div><dt>1 km</dt><dd>local safety radius</dd></div>
          </dl>
        </div>
        <div className="hero-graphic" aria-label="Stylized map of Philadelphia data points">
          <div className="map-label label-west">West Philly</div>
          <div className="map-label label-center">Center City</div>
          <div className="map-label label-north">North Philly</div>
          <span className="district d1"></span><span className="district d2"></span><span className="district d3"></span><span className="district d4"></span><span className="district d5"></span>
          <span className="route route-a"></span><span className="route route-b"></span><span className="route route-c"></span>
          <span className="pin p1"></span><span className="pin p2"></span><span className="pin p3"></span><span className="pin p4"></span><span className="pin p5"></span><span className="pin p6"></span>
          <div className="map-card"><span className="pulse"></span><strong>1,000 m</strong><small>incident radius</small></div>
        </div>
      </section>

      <section className="explorer" id="explore" aria-labelledby="explore-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Explorer</p>
            <h2 id="explore-title">Start with the question you have.</h2>
          </div>
          <p>Each view is backed by a dedicated database query and designed for a real city-search task.</p>
        </div>

        <div className="explorer-shell">
          <div className="mode-tabs" role="tablist" aria-label="Search modes">
            {[['property', 'Property search'], ['safety', 'Safety nearby'], ['transit', 'Transit access']].map(([m, label]) => (
              <button key={m} className={`mode-tab${mode === m ? ' active' : ''}`} role="tab" aria-selected={mode === m} onClick={() => changeMode(m)}>{label}</button>
            ))}
          </div>

          <form className="search-panel" onSubmit={search}>
            {mode === 'property' && (
              <div className="fields mode-fields">
                <label>ZIP code<input value={zip} onChange={e => setZip(e.target.value)} inputMode="numeric" maxLength={5} /></label>
                <label>Minimum value<input value={minValue} onChange={e => setMinValue(e.target.value)} inputMode="numeric" /></label>
                <label>Maximum value<input value={maxValue} onChange={e => setMaxValue(e.target.value)} inputMode="numeric" /></label>
              </div>
            )}
            {mode === 'safety' && (
              <div className="fields mode-fields">
                <label>Parcel number<input value={parcel} onChange={e => setParcel(e.target.value)} /></label>
                <label>Search radius
                  <select value={radius} onChange={e => setRadius(e.target.value)}>
                    <option value="500">500 meters</option><option value="1000">1 kilometer</option><option value="2000">2 kilometers</option>
                  </select>
                </label>
              </div>
            )}
            {mode === 'transit' && (
              <div className="fields mode-fields">
                <label>SEPTA stop ID<input value={stopId} onChange={e => setStopId(e.target.value)} /></label>
              </div>
            )}
            <button className="button button-primary search-button" type="submit" disabled={loading}>
              {loading ? 'Searching…' : <>Run search <span aria-hidden="true">→</span></>}
            </button>
          </form>

          <div className="result-area" aria-live="polite">
            <div className="result-topline">
              <p>{title}</p>
              <span className="query-chip">{route}</span>
            </div>
            {loading && <p className="demo-note"><CircularProgress size={18} /> Querying the database…</p>}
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
              : <p className="demo-note">Results come live from the PostgreSQL database on AWS RDS.</p>)}
          </div>
        </div>
      </section>

      <section id="insights" className="insights" aria-labelledby="insights-title">
        <div className="section-heading dark-heading">
          <div>
            <p className="eyebrow">Complex queries</p>
            <h2 id="insights-title">Patterns, not just records.</h2>
          </div>
          <p>Analysis views turn the raw tables into useful comparisons for residents and city researchers.</p>
        </div>
        <div className="insight-grid">
          <Link to="/properties/33185300" className="insight-card tall-card"><span className="card-number">Q5</span><h3>Resolution time</h3><p>Compare a property’s violation resolution time with the city average for each category.</p><span className="route-tag">/resolution_time/:opa_account_num</span></Link>
          <Link to="/safety" className="insight-card"><span className="card-number">Q4 · Q6</span><h3>Incidents nearby</h3><p>Yearly incident categories, and ranked categories within a distance of a property.</p><span className="route-tag">/nearby_incidents/:parcel_number</span></Link>
          <Link to="/transit" className="insight-card"><span className="card-number">Q8 · Q9</span><h3>Transit near risk</h3><p>Find the SEPTA routes serving stops near high-violation properties.</p><span className="route-tag">/high_violation_routes</span></Link>
          <Link to="/violations" className="insight-card"><span className="card-number">Q7 · Q10</span><h3>Open violations</h3><p>Summarize open code violations and find high-violation properties near transit.</p><span className="route-tag">/open_violations</span></Link>
        </div>
      </section>

      <section id="data" className="data-section">
        <p className="eyebrow">Data model</p>
        <h2>One property graph, four perspectives.</h2>
        <div className="data-flow">
          <div className="flow-node primary-node"><span>01</span><strong>Properties</strong><small>address · value · geography</small></div>
          <div className="flow-line"></div>
          <div className="flow-node"><span>02</span><strong>Violations</strong><small>status · category · resolution</small></div>
          <div className="flow-node"><span>03</span><strong>Incidents</strong><small>offense · date · geography</small></div>
          <div className="flow-node"><span>04</span><strong>SEPTA</strong><small>stops · routes · proximity</small></div>
        </div>
      </section>

      <footer><span>PHILLY HOMECHECK</span><span>CIS 5500 project · React + Express + PostgreSQL</span><span>Built for exploring public data thoughtfully.</span></footer>
    </main>
  );
}
