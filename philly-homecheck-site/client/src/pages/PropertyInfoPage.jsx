import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DataGrid } from '@mui/x-data-grid';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import AddressSearch from '../components/AddressSearch';
import PropertyMap from '../components/PropertyMap';
import SourceLink from '../components/SourceLink';
import TopicIcon from '../components/TopicIcon';
import Mural from '../components/Mural';
import { CHART_COLORS, formatCurrency, formatDate, formatDistance, formatNumber, formatOpaAccount, getPropertyCoords } from '../helpers/formatter';
import { SOURCES } from '../helpers/sources';
import { API_URL } from '../helpers/api';

const api = API_URL;

const COMPARISON_LABELS = {
  'Above Average': 'Slower than city',
  'Below Average': 'Faster than city',
  'Equal to Average': 'Same as city',
};

const comparisonClass = (comparison) => {
  if (comparison === 'Above Average') return 'status status-open';
  if (comparison === 'Below Average') return 'status status-closed';
  return 'status';
};

// Report for one home (like AlbumInfoPage in HW4). The URL carries the parcel number, but users get
// here by picking an address. Q1 (basic info), Q3 (violations by category), Q5 (resolution time vs.
// city average), Q6 (crime nearby), Q10 (open violations by address) and the auxiliary
// /nearby_stops route (SEPTA stops nearby).
export default function PropertyInfoPage() {
  const { parcel_number } = useParams();
  const navigate = useNavigate();
  const opa = formatOpaAccount(parcel_number);

  const [propertyData, setPropertyData] = useState(null);
  const [violationData, setViolationData] = useState([]);
  const [resolutionData, setResolutionData] = useState([]);
  const [incidentData, setIncidentData] = useState([]);
  const [stopData, setStopData] = useState([]);
  const [openViolationData, setOpenViolationData] = useState([]);
  const [radius, setRadius] = useState('1000');
  const [pageSize, setPageSize] = useState(10);
  // Which part of the report is showing: overview, violations, safety or transit
  const [tab, setTab] = useState('overview');
  // Which of the slower lookups have answered, so the page can say "Loading…" instead of "none"
  const [loaded, setLoaded] = useState({ violations: false, incidents: false, stops: false });
  const markLoaded = (key) => setLoaded(prev => ({ ...prev, [key]: true }));

  useEffect(() => {
    setPropertyData(null);
    setOpenViolationData([]);
    setViolationData([]);
    setStopData([]);
    setLoaded(prev => ({ ...prev, violations: false, stops: false }));
    fetch(`${api}/property/${encodeURIComponent(parcel_number)}`)
      .then(res => res.json())
      .then(resJson => {
        setPropertyData(resJson);
        if (resJson?.address_normalized) {
          return fetch(`${api}/open_violations?address=${encodeURIComponent(resJson.address_normalized)}`)
            .then(res => res.json())
            .then(rows => setOpenViolationData(Array.isArray(rows) ? rows : []));
        }
        return undefined;
      });

    fetch(`${api}/property_violations/${encodeURIComponent(opa)}`)
      .then(res => res.json())
      .then(resJson => { setViolationData(Array.isArray(resJson) ? resJson : []); markLoaded('violations'); });

    fetch(`${api}/resolution_time/${encodeURIComponent(opa)}`)
      .then(res => res.json())
      .then(resJson => setResolutionData(resJson));

    fetch(`${api}/nearby_stops/${encodeURIComponent(parcel_number)}?radius_meters=500&limit=12`)
      .then(res => res.json())
      .then(resJson => { setStopData(Array.isArray(resJson) ? resJson : []); markLoaded('stops'); });
  }, [parcel_number]);

  useEffect(() => {
    setLoaded(prev => ({ ...prev, incidents: false }));
    fetch(`${api}/nearby_incidents/${encodeURIComponent(parcel_number)}?radius_meters=${radius}`)
      .then(res => res.json())
      .then(resJson => {
        setIncidentData((Array.isArray(resJson) ? resJson : []).map(row => ({ id: row.offense_category, ...row })));
        markLoaded('incidents');
      });
  }, [parcel_number, radius]);

  const found = propertyData && Object.keys(propertyData).length > 0;
  const totalViolations = violationData.reduce((sum, row) => sum + row.violation_count, 0);
  const openViolationCount = openViolationData.reduce((sum, row) => sum + Number(row.open_violation_count ?? 0), 0);
  const totalIncidents = incidentData.reduce((sum, row) => sum + row.incident_count, 0);
  const distanceLabel = radius === '500' ? '500 m' : radius === '2000' ? '2 km' : '1 km';
  const coords = found ? getPropertyCoords(propertyData) : null;
  const nearestStop = stopData[0];
  const address = found ? propertyData.address_normalized : (propertyData === null ? 'Loading…' : 'Property not found');

  const incidentColumns = [
    { field: 'frequency_rank', headerName: 'Rank', width: 90 },
    { field: 'offense_category', headerName: 'Type of crime', flex: 1 },
    { field: 'incident_count', headerName: 'Reports', width: 130 },
    { field: 'avg_distance_meters', headerName: 'Avg. distance (m)', width: 170 },
  ];

  return (
    <main className='page report-page theme-homes' data-tab={tab}>
      <header className='report-head'>
        {/* Every address gets its own mural: the pattern is seeded by the parcel number */}
        <Mural seed={String(parcel_number)} cols={3} rows={3} className='head-mural' />
        <p className='kicker'>Property report</p>
        <h1>{address}</h1>
        {found && <p className='report-sub'>Philadelphia, PA {propertyData.zip_code}</p>}
        <div className='report-actions'>
          {found && (
            <Link className='button button-secondary' to={`/compare?a=${encodeURIComponent(parcel_number)}`}>
              Compare with another home
            </Link>
          )}
          <div className='report-search'>
            <AddressSearch key={parcel_number} label='Look up another address' value={null}
              onChange={(option) => { if (option) navigate(`/properties/${encodeURIComponent(option.parcel_number)}`); }} />
          </div>
        </div>
      </header>

      <div className='report-summary' role='region' aria-label='Property summary'>
        <div className='summary-item'>
          <span className='summary-label'>Open violations</span>
          <strong className='summary-value tabular'>{found ? formatNumber(openViolationCount) : '—'}</strong>
          <span className='summary-note'>{openViolationCount === 0 ? 'None listed as open' : 'Still listed as open'}</span>
        </div>
        <div className='summary-item'>
          <span className='summary-label'>Flood zone</span>
          <strong className='summary-value'>Not available</strong>
          <span className='summary-note'>Not in the city property records we have</span>
        </div>
        <div className='summary-item'>
          <span className='summary-label'>Nearest transit</span>
          <strong className='summary-value'>{nearestStop ? nearestStop.stop_name : (found && loaded.stops ? 'None within 500 m' : '—')}</strong>
          <span className='summary-note'>
            {nearestStop
              ? `${formatDistance(nearestStop.distance_meters)} away${nearestStop.routes ? ` · Routes ${nearestStop.routes}` : ''}`
              : 'SEPTA stops within about a 6-minute walk'}
          </span>
        </div>
      </div>

      <div className='report-tabs' role='tablist' aria-label='Report sections'>
        {[
          ['overview', 'homes', 'Overview', null, true],
          ['violations', 'violations', 'Violations', totalViolations, loaded.violations],
          ['safety', 'safety', 'Crime nearby', totalIncidents, loaded.incidents],
          ['transit', 'transit', 'Transit', stopData.length, loaded.stops],
        ].map(([id, topic, label, count, ready]) => (
          <button key={id} type='button' role='tab' aria-selected={tab === id}
            className={`report-tab theme-${topic}${tab === id ? ' active' : ''}`} onClick={() => setTab(id)}>
            <TopicIcon name={topic} size={20} />
            {label}
            {count !== null && <span className='tab-count tabular'>{ready ? formatNumber(count) : '…'}</span>}
          </button>
        ))}
      </div>

      <section className='report-section report-first' data-section='overview'>
        <h2>About this property</h2>
        {found
          ? (
            <>
              <table className='plain-table'>
                <tbody>
                  <tr><th scope='row'>Assessed market value</th><td className='tabular'>{formatCurrency(propertyData.market_value)}</td></tr>
                  <tr><th scope='row'>Year built</th><td className='tabular'>{propertyData.year_built || '—'}</td></tr>
                  <tr><th scope='row'>Property type</th><td>{propertyData.category_code_description || '—'}</td></tr>
                  <tr><th scope='row'>Bedrooms / bathrooms</th><td className='tabular'>{propertyData.number_of_bedrooms ?? '—'} beds · {propertyData.number_of_bathrooms ?? '—'} baths</td></tr>
                  <tr><th scope='row'>Total area</th><td className='tabular'>{propertyData.total_area ? `${formatNumber(propertyData.total_area)} sq ft` : '—'}</td></tr>
                  <tr><th scope='row'>Code violations since 2019</th><td className='tabular'>{formatNumber(totalViolations)}</td></tr>
                  <tr><th scope='row'>Crimes reported within {distanceLabel} (2026)</th><td className='tabular'>{formatNumber(totalIncidents)}</td></tr>
                </tbody>
              </table>
              <p className='record-help'>City assessment, not a listing price or rent.</p>
              <SourceLink href={SOURCES.properties.href}>{SOURCES.properties.label}</SourceLink>
            </>
          )
          : <p className='demo-note'>{propertyData === null ? 'Loading…' : 'We could not find this property. Try searching the address again.'}</p>}
      </section>

      <aside className='report-map'>
        <PropertyMap coords={coords} address={found ? propertyData.address_normalized : ''} loading={propertyData === null} />
      </aside>

      <div className='report-rest'>
        <section className='report-section theme-violations' data-section='violations'>
          <h2>Open violations</h2>
          <p className='query-description'>Problems Licenses &amp; Inspections still lists as open, by type, with the oldest recorded date.</p>
          {openViolationData.length
            ? (
              <table className='plain-table'>
                <thead>
                  <tr>
                    <th scope='col'>Oldest date</th>
                    <th scope='col'>Type</th>
                    <th scope='col'>Open</th>
                    <th scope='col'>Days open (oldest)</th>
                    <th scope='col'>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {openViolationData.map(row => (
                    <tr key={row.category}>
                      <td className='tabular'>{formatDate(row.oldest_violation_date)}</td>
                      <td>{row.category}</td>
                      <td className='tabular'>{formatNumber(row.open_violation_count)}</td>
                      <td className='tabular'>{formatNumber(row.oldest_violation_age_days)}</td>
                      <td><span className='status status-open'>OPEN</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
            : <p className='demo-note'>No open violations are listed for this address.</p>}
          <SourceLink href={SOURCES.violations.href}>{SOURCES.violations.label}</SourceLink>
        </section>

        <section className='report-section theme-violations' data-section='violations'>
          <h2>Code violations since 2019, by type</h2>
          <p className='query-description'>Licenses &amp; Inspections violations at this address since January 2019.</p>
          {violationData.length
            ? (
              <>
                <table className='plain-table'>
                  <thead>
                    <tr><th scope='col'>Type</th><th scope='col'>Count</th></tr>
                  </thead>
                  <tbody>
                    {violationData.map(row => (
                      <tr key={row.category}>
                        <td>{row.category}</td>
                        <td className='tabular'>{formatNumber(row.violation_count)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {/* drawn only while its tab is open: a chart cannot measure itself inside a hidden section */}
                {tab === 'violations' && (
                <div className='chart'>
                  <ResponsiveContainer width='100%' height={Math.max(120, violationData.length * 42)}>
                    <BarChart data={violationData} layout='vertical' margin={{ left: 16, right: 8, top: 8, bottom: 0 }}>
                      <CartesianGrid strokeDasharray='3 3' stroke='#e6dcc6' horizontal={false} />
                      <XAxis type='number' allowDecimals={false} stroke='#16122b' fontSize={12} />
                      <YAxis type='category' dataKey='category' width={150} stroke='#16122b' fontSize={12} />
                      <Tooltip cursor={{ fill: 'rgba(22, 18, 43, 0.06)' }} />
                      <Bar dataKey='violation_count' name='Violations' fill='#ffc933' radius={[0, 10, 10, 0]} barSize={24}>
                        {violationData.map((row, i) => <Cell key={row.category} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                )}
              </>
            )
            : <p className='demo-note'>{loaded.violations ? 'No code violations recorded for this property since 2019.' : 'Loading…'}</p>}
          <SourceLink href={SOURCES.violations.href}>{SOURCES.violations.label}</SourceLink>
        </section>

        <section className='report-section theme-violations' data-section='violations'>
          <h2>How fast problems were resolved</h2>
          <p className='query-description'>Average days from a violation to its resolution at this property, compared with the citywide average for the same type.</p>
          {resolutionData.length
            ? (
              <div className='table-scroll'>
              <table className='plain-table'>
                <thead>
                  <tr>
                    <th scope='col'>Type</th>
                    <th scope='col'>Resolved</th>
                    <th scope='col'>Here (days)</th>
                    <th scope='col'>City average (days)</th>
                    <th scope='col'>Difference</th>
                    <th scope='col'>Compared with city</th>
                  </tr>
                </thead>
                <tbody>
                  {resolutionData.map(row => (
                    <tr key={row.category}>
                      <td>{row.category}</td>
                      <td className='tabular'>{formatNumber(row.violations_with_resolution_time)}</td>
                      <td className='tabular'>{formatNumber(row.property_avg_resolution_days)}</td>
                      <td className='tabular'>{formatNumber(row.city_avg_resolution_days)}</td>
                      <td className='tabular'>{formatNumber(row.difference_days)}</td>
                      <td><span className={comparisonClass(row.comparison)}>{COMPARISON_LABELS[row.comparison] ?? row.comparison}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )
            : <p className='demo-note'>No resolved violations for this property.</p>}
          <SourceLink href={SOURCES.violations.href}>{SOURCES.violations.label}</SourceLink>
        </section>

        <section className='report-section theme-safety' data-section='safety'>
          <h2>Crime reported nearby</h2>
          <p className='query-description'>Police-reported incidents in 2026 (through Oct 16) around this address, most common types first.</p>
          <div className='search-panel compact-panel'>
            <div className='fields mode-fields'>
              <div className='chip-field'>
                <span id='report-distance'>Distance from this home</span>
                <div className='chips' role='radiogroup' aria-labelledby='report-distance'>
                  {[['500', '500 m · 6 min walk'], ['1000', '1 km · 12 min walk'], ['2000', '2 km']].map(([value, label]) => (
                    <button key={value} type='button' role='radio' aria-checked={radius === value}
                      className={`chip${radius === value ? ' active' : ''}`} onClick={() => setRadius(value)}>{label}</button>
                  ))}
                </div>
              </div>
            </div>
          </div>
          {incidentData.length
            ? (
              tab === 'safety' && (
              <div className='result-area flush'>
                <DataGrid
                  rows={incidentData}
                  columns={incidentColumns}
                  pageSize={pageSize}
                  rowsPerPageOptions={[5, 10, 25]}
                  onPageSizeChange={(newPageSize) => setPageSize(newPageSize)}
                  autoHeight
                />
              </div>
              )
            )
            : <p className='demo-note'>{loaded.incidents ? `No reported crimes within ${distanceLabel} of this address.` : 'Counting reports nearby…'}</p>}
          <SourceLink href={SOURCES.crime.href}>{SOURCES.crime.label}</SourceLink>
        </section>

        <section className='report-section theme-transit' data-section='transit'>
          <h2>SEPTA stops near this home</h2>
          <p className='query-description'>Stops within 500 m, nearest first. Choose a stop to see every route that serves it.</p>
          {stopData.length
            ? (
              <table className='plain-table'>
                <thead>
                  <tr>
                    <th scope='col'>Stop</th>
                    <th scope='col'>Distance</th>
                    <th scope='col'>Routes</th>
                  </tr>
                </thead>
                <tbody>
                  {stopData.map(s => (
                    <tr key={s.stop_id}>
                      <td><Link to={`/transit?stop_id=${encodeURIComponent(s.stop_id)}`}>{s.stop_name}</Link></td>
                      <td className='tabular'>{formatDistance(s.distance_meters)}</td>
                      <td>{s.routes ? s.routes : 'No routes listed'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
            : <p className='demo-note'>{loaded.stops ? 'No SEPTA stops within 500 m of this property.' : 'Loading…'}</p>}
          <SourceLink href={SOURCES.septa.href}>{SOURCES.septa.label}</SourceLink>
        </section>
      </div>
    </main>
  );
}
