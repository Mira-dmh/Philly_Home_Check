import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import Mural from '../components/Mural';
import PosterStat from '../components/PosterStat';
import AddressSearch from '../components/AddressSearch';
import LazyTable from '../components/LazyTable';
import StopSearch from '../components/StopSearch';
import { formatNumber, formatRouteType } from '../helpers/formatter';
import { API_URL } from '../helpers/api';
import SourceLink from '../components/SourceLink';
import { SOURCES } from '../helpers/sources';

const EXAMPLE_STOP = { stop_id: 'rail_90005', stop_name: 'Suburban Station', routes: 'AIR, CHE, CHW, CYN, FOX, LAN, MED, NOR, PAO, TRE, WAR, WIL, WTR', route_type: 2 };

// Q8 (routes serving a stop, chosen by stop name or from the stops near an address via the auxiliary
// routes /search_stops and /nearby_stops) and Q9 (routes near top-10% violation properties).
// The property report links here with ?stop_id=... to show the routes of one of its nearby stops.
export default function TransitPage() {
  const [searchParams] = useSearchParams();
  const linkedStopId = searchParams.get('stop_id');

  const [stop, setStop] = useState(linkedStopId ? null : EXAMPLE_STOP);
  const [stopId, setStopId] = useState(linkedStopId ?? EXAMPLE_STOP.stop_id);
  const [routeData, setRouteData] = useState([]);
  const [routesLoading, setRoutesLoading] = useState(true);
  const [home, setHome] = useState(null);
  const [nearbyStops, setNearbyStops] = useState(null);

  // Q8 runs whenever the chosen stop changes
  useEffect(() => {
    if (!stopId) return;
    setRoutesLoading(true);
    fetch(`${API_URL}/stop_routes/${encodeURIComponent(stopId)}`)
      .then(res => res.json())
      .then(resJson => setRouteData(Array.isArray(resJson) ? resJson : []))
      .catch(err => {
        console.error(err);
        alert('Unable to load routes. Please try again.');
      })
      .finally(() => setRoutesLoading(false));
  }, [stopId]);

  useEffect(() => {
    if (linkedStopId) { setStop(null); setStopId(linkedStopId); }
  }, [linkedStopId]);

  const chooseStop = (option) => {
    setStop(option);
    if (option) setStopId(option.stop_id);
  };

  const chooseHome = (option) => {
    setHome(option);
    setNearbyStops(null);
    if (!option) return;
    fetch(`${API_URL}/nearby_stops/${encodeURIComponent(option.parcel_number)}?radius_meters=500&limit=12`)
      .then(res => res.json())
      .then(resJson => setNearbyStops(Array.isArray(resJson) ? resJson : []));
  };

  const stopName = stop?.stop_name ?? routeData[0]?.stop_name ?? 'this stop';

  const columns = [
    { field: 'route_rank', headerName: 'Rank' },
    { field: 'short_name', headerName: 'Route' },
    { field: 'long_name', headerName: 'Name' },
    { field: 'high_violation_properties_served', headerName: 'Problem properties nearby', renderCell: (row) => formatNumber(row.high_violation_properties_served) },
    { field: 'nearby_stops', headerName: 'Stops involved' },
  ];

  return (
    <main className='page theme-transit'>
      <div className='section-heading'>
        <Mural seed='transit' cols={4} rows={3} className='poster-mural' />
        <PosterStat dataset={3} />
        <div>
          <p className='eyebrow'>Transit</p>
          <h2>SEPTA stops and routes</h2>
        </div>
        <p>Find the buses, trolleys, subways and Regional Rail lines at a stop, or the stops closest to an address.</p>
      </div>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div>
            <p className='eyebrow'>Routes at a stop</p>
            <h3>Which routes stop here?</h3>
            <p className='query-description'>Type part of a stop or station name, e.g. “Suburban Station” or “Broad St &amp; Walnut”.</p>
          </div>
        </div>
        <form className='search-panel' onSubmit={(e) => e.preventDefault()}>
          <div className='fields mode-fields'>
            <StopSearch label='SEPTA stop or station' value={stop} onChange={chooseStop} />
          </div>
        </form>
        <div className='result-area'>
          {routeData.length
            ? <>
                <p className='chart-title'>{routeData.length} route{routeData.length > 1 ? 's' : ''} at {stopName}</p>
                <div className='result-grid'>
                  {routeData.map(route => (
                    <article key={`${route.short_name}-${route.long_name}`} className={`property-result rt-${route.route_type}`}>
                      <span className='route-bullet' aria-label={`Route ${route.short_name ?? ''}`}>{route.short_name ?? '—'}</span>
                      <div>
                        <h3>{route.long_name}</h3>
                        <p className='result-meta'>{formatRouteType(route.route_type)}</p>
                      </div>
                    </article>
                  ))}
                </div>
              </>
            : <p className='demo-note'>{routesLoading ? 'Loading routes…' : `No routes are listed for ${stopName}.`}</p>}
        </div>
      </section>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div>
            <p className='eyebrow'>Near a home</p>
            <h3>SEPTA stops near an address</h3>
            <p className='query-description'>Stops within 500 m, nearest first. Pick one to see its routes above.</p>
          </div>
        </div>
        <form className='search-panel' onSubmit={(e) => e.preventDefault()}>
          <div className='fields mode-fields'>
            <AddressSearch label='Address' value={home} onChange={chooseHome} />
          </div>
        </form>
        {home && !nearbyStops && <p className='demo-note'>Finding stops nearby…</p>}
        {nearbyStops && (
          <div className='result-area'>
            {nearbyStops.length
              ? <div className='stop-list'>
                  {nearbyStops.map(s => (
                    <button key={s.stop_id} type='button' className={`stop-item${s.stop_id === stopId ? ' active' : ''}`}
                      onClick={() => { chooseStop(s); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                      <strong>{s.stop_name}</strong>
                      <span>{s.distance_meters} m away · {s.routes ? `Routes ${s.routes}` : 'No routes listed'}</span>
                    </button>
                  ))}
                </div>
              : <p className='demo-note'>No SEPTA stops within 500 m of {home?.address_normalized}.</p>}
          </div>
        )}
      </section>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div>
            <p className='eyebrow'>Citywide</p>
            <h3>Routes that pass the most problem properties</h3>
            <p className='query-description'>“Problem properties” are the 10% of properties with the most code violations. Routes are ranked by how many of them have one of the route’s stops within 750 m.</p>
          </div>
        </div>
        <div className='result-area'>
          <LazyTable route={`${API_URL}/high_violation_routes`} columns={columns}
            defaultPageSize={10} rowsPerPageOptions={[10, 25, 50]} />
          <SourceLink href={SOURCES.septa.href}>{SOURCES.septa.label}</SourceLink>
        </div>
      </section>
    </main>
  );
}
