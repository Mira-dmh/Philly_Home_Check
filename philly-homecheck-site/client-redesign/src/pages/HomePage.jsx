import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CircularProgress } from '@mui/material';

import AddressSearch from '../components/AddressSearch';
import StopSearch from '../components/StopSearch';
import PropertyCard from '../components/PropertyCard';
import Mural from '../components/Mural';
import TopicIcon from '../components/TopicIcon';
import { DATA_COVERAGE } from '../components/DataCoverage';
import { formatCurrency, formatRouteType } from '../helpers/formatter';
import { API_URL } from '../helpers/api';

const EXAMPLE_HOME = { parcel_number: '251007000', address_normalized: '2612 E SOMERSET ST', zip_code: '19134', parcel_count: 1 };
const EXAMPLE_STOP = { stop_id: 'rail_90005', stop_name: 'Suburban Station', routes: 'AIR, CHE, CHW, CYN, FOX, LAN, MED, NOR, PAO, TRE, WAR, WIL, WTR', route_type: 2 };
const EXAMPLE_ADDRESSES = [
  { parcel_number: EXAMPLE_HOME.parcel_number, label: EXAMPLE_HOME.address_normalized },
  { parcel_number: '886760975', label: '5400 Lindbergh Blvd' },
];

// Topic tiles on the home page: each links to its page and shows the size of the dataset behind it
// (DATA_COVERAGE is in the same order: properties, violations, crime, transit)
const TOPICS = [
  { to: '/properties', theme: 'homes', title: 'Homes', text: 'Assessed value, year built and size from the Office of Property Assessment.' },
  { to: '/violations', theme: 'violations', title: 'Code violations', text: 'Licenses & Inspections violations since 2019, including those still open.' },
  { to: '/safety', theme: 'safety', title: 'Safety', text: 'Police-reported crime by type, citywide or around one address.' },
  { to: '/transit', theme: 'transit', title: 'Transit', text: 'SEPTA stops within 500 m and every route that serves them.' },
];
const MODES = [['property', 'homes', 'Homes in a ZIP code'], ['safety', 'safety', 'Crime near an address'], ['transit', 'transit', 'Routes at a stop']];
const DISTANCES = [['500', '500 m'], ['1000', '1 km'], ['2000', '2 km']];
// Total number of rows across the four datasets, e.g. "1.45"
const TOTAL_RECORDS = DATA_COVERAGE.reduce((sum, d) => sum + Number(d.detail.split(' ')[0].replace(/,/g, '')), 0);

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
    <main id="top" className="page home-page">
      {selectedParcel && <PropertyCard parcelNumber={selectedParcel} handleClose={() => setSelectedParcel(null)} />}

      <div className="bento">
        <section className="tile tile-hero">
          <p className="eyebrow">Philadelphia open data, one address at a time</p>
          <h1>Look up <span className="word word-a">any</span> <span className="word word-b">Philadelphia</span> <span className="word word-c">address</span></h1>
          <p className="lede">See the city’s assessed value, L&amp;I code-violation history, police-reported crime nearby, and SEPTA stops for one home.</p>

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
        </section>

        <figure className="tile tile-photo">
          <img
            src="/images/philadelphia-rowhouses.jpg"
            alt="Brick rowhouses on the 1400 block of Christian Street in Philadelphia, in daylight"
            width="1920"
            height="921"
          />
          <figcaption className="hero-credit">
            Christian Street rowhouses, December 2021. Photograph: Nolabob (cropped),{' '}
            <a href="https://commons.wikimedia.org/wiki/File:Row_homes_on_Christian_Street.jpg" target="_blank" rel="noopener noreferrer">Wikimedia Commons, CC BY-SA 4.0</a>.
          </figcaption>
        </figure>

        <div className="tile tile-mural"><Mural seed="home" cols={4} rows={3} /></div>

        <div className="tile tile-count">
          <span className="count-value">{(TOTAL_RECORDS / 1e6).toFixed(2)}<small>M</small></span>
          <span className="count-label">city records behind every search</span>
        </div>

        {TOPICS.map((t, i) => {
          const [count, ...unit] = DATA_COVERAGE[i].detail.split(' ');
          return (
            <Link className={`tile tile-topic theme-${t.theme}`} to={t.to} key={t.to}>
              <span className="topic-top">
                <span className="topic-icon"><TopicIcon name={t.theme} size={26} /></span>
                <span className="go" aria-hidden="true">→</span>
              </span>
              <span className="topic-count">{count}</span>
              <span className="topic-unit">{unit.join(' ')}</span>
              <h2>{t.title}</h2>
              <p>{t.text}</p>
              <span className="topic-coverage">{DATA_COVERAGE[i].coverage}</span>
            </Link>
          );
        })}

        <section className={`tile tile-explorer theme-${mode === 'property' ? 'homes' : mode}`} id="explore" aria-labelledby="explore-title">
          <div className="section-title">
            <p className="eyebrow">Quick search</p>
            <h2 id="explore-title">Three ways to browse</h2>
            <p>Prices are the city’s assessed market values, not listing prices or rents.</p>
          </div>
          <div className="mode-tabs" role="tablist" aria-label="Search modes">
            {MODES.map(([m, icon, label]) => (
              <button key={m} className={`mode-tab theme-${icon}${mode === m ? ' active' : ''}`} role="tab" aria-selected={mode === m} onClick={() => changeMode(m)}>
                <TopicIcon name={icon} size={20} />{label}
              </button>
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
                <div className="chip-field">
                  <span id="home-distance">Distance</span>
                  <div className="chips" role="radiogroup" aria-labelledby="home-distance">
                    {DISTANCES.map(([value, label]) => (
                      <button key={value} type="button" role="radio" aria-checked={radius === value}
                        className={`chip${radius === value ? ' active' : ''}`} onClick={() => setRadius(value)}>{label}</button>
                    ))}
                  </div>
                </div>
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

        <Link className="tile tile-compare theme-compare" to="/compare">
          <Mural seed="compare-tile" cols={4} rows={2} />
          <span className="compare-copy">
            <span className="eyebrow">Compare</span>
            <h2>Two homes, side by side</h2>
            <p>Value, violations, nearby crime and transit in one table.</p>
            <span className="go" aria-hidden="true">→</span>
          </span>
        </Link>
      </div>
    </main>
  );
}
