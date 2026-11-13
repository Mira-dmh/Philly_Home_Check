import { useEffect, useState } from 'react';

import LazyTable from '../components/LazyTable';
import { formatNumber, formatRouteType } from '../helpers/formatter';
import config from '../config.json';

// Q8 (routes serving a stop) and Q9 (routes near top-10% violation properties)
export default function TransitPage() {
  const [stopId, setStopId] = useState('bus_10');
  const [routeData, setRouteData] = useState([]);

  const search = (id) => {
    fetch(`http://${config.server_host}:${config.server_port}/stop_routes/${encodeURIComponent(id.trim())}`)
      .then(res => res.json())
      .then(resJson => setRouteData(resJson))
      .catch(err => {
        console.error(err);
        alert('Unable to load routes. Please try again.');
      });
  };

  useEffect(() => {
    search(stopId);
  }, []);

  const columns = [
    { field: 'route_rank', headerName: 'Rank' },
    { field: 'short_name', headerName: 'Route' },
    { field: 'long_name', headerName: 'Name' },
    { field: 'high_violation_properties_served', headerName: 'High-violation properties', renderCell: (row) => formatNumber(row.high_violation_properties_served) },
    { field: 'nearby_stops', headerName: 'Nearby stops' },
  ];

  return (
    <main className='page'>
      <div className='section-heading'>
        <div>
          <p className='eyebrow'>Transit</p>
          <h2>SEPTA access, stop by stop.</h2>
        </div>
        <p>See which routes serve a stop, and which routes run closest to the city’s highest-violation properties.</p>
      </div>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div><p className='eyebrow'>Q8</p><h3>Routes serving a SEPTA stop</h3></div>
          <span className='query-chip'>GET /stop_routes/:stop_id</span>
        </div>
        <form className='search-panel' onSubmit={(e) => { e.preventDefault(); search(stopId); }}>
          <div className='fields mode-fields'>
            <label>SEPTA stop ID<input value={stopId} onChange={e => setStopId(e.target.value)} /></label>
          </div>
          <button className='button button-primary search-button' type='submit'>Run query <span aria-hidden='true'>→</span></button>
        </form>
        <div className='result-area'>
          {routeData.length
            ? <div className='result-grid'>
                {routeData.map((route, i) => (
                  <article key={`${route.short_name}-${route.long_name}`} className='property-result'>
                    <div className={`result-accent ${['teal', 'amber', 'coral'][i % 3]}`}></div>
                    <p className='result-type'>SEPTA ROUTE · {route.stop_name}</p>
                    <h3>Route {route.short_name ?? '—'}</h3>
                    <p className='result-meta'>{route.long_name}</p>
                    <div className='result-bottom'><strong>{formatRouteType(route.route_type)}</strong><span>{route.stop_id}</span></div>
                  </article>
                ))}
              </div>
            : <p className='demo-note'>No routes found for that stop ID.</p>}
        </div>
      </section>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div>
            <p className='eyebrow'>Q9</p>
            <h3>Routes near high-violation properties</h3>
            <p className='query-description'>Routes serving stops within 750 m of properties in the top 10% by violation count. The first load takes about 20 seconds; later pages are cached by the server.</p>
          </div>
          <span className='query-chip'>GET /high_violation_routes</span>
        </div>
        <div className='result-area'>
          <LazyTable route={`http://${config.server_host}:${config.server_port}/high_violation_routes`} columns={columns}
            defaultPageSize={10} rowsPerPageOptions={[10, 25, 50]} />
        </div>
      </section>
    </main>
  );
}
