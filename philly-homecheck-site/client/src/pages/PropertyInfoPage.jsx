import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material';
import { DataGrid } from '@mui/x-data-grid';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import AddressSearch from '../components/AddressSearch';
import { formatCurrency, formatOpaAccount } from '../helpers/formatter';
import config from '../config.json';

// Plain-English labels for the Q5 comparison (a longer average resolution time is worse)
const COMPARISON_LABELS = {
  'Above Average': 'Slower than city',
  'Below Average': 'Faster than city',
  'Equal to Average': 'Same as city',
};

// Report for one home (like AlbumInfoPage in HW4). The URL carries the parcel number, but users get
// here by picking an address. Q1 (basic info), Q3 (violations by category), Q5 (resolution time vs.
// city average), Q6 (crime nearby) and the auxiliary /nearby_stops route (SEPTA stops nearby)
export default function PropertyInfoPage() {
  const { parcel_number } = useParams();
  const navigate = useNavigate();
  // violations.opa_account_num always has 9 digits; some parcel numbers lost their leading zero
  const opa = formatOpaAccount(parcel_number);

  const [propertyData, setPropertyData] = useState(null);
  const [violationData, setViolationData] = useState([]);
  const [resolutionData, setResolutionData] = useState([]);
  const [incidentData, setIncidentData] = useState([]);
  const [stopData, setStopData] = useState([]);
  const [radius, setRadius] = useState('1000');
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    setPropertyData(null);
    fetch(`http://${config.server_host}:${config.server_port}/property/${encodeURIComponent(parcel_number)}`)
      .then(res => res.json())
      .then(resJson => setPropertyData(resJson));

    fetch(`http://${config.server_host}:${config.server_port}/property_violations/${encodeURIComponent(opa)}`)
      .then(res => res.json())
      .then(resJson => setViolationData(resJson));

    fetch(`http://${config.server_host}:${config.server_port}/resolution_time/${encodeURIComponent(opa)}`)
      .then(res => res.json())
      .then(resJson => setResolutionData(resJson));

    fetch(`http://${config.server_host}:${config.server_port}/nearby_stops/${encodeURIComponent(parcel_number)}?radius_meters=500&limit=12`)
      .then(res => res.json())
      .then(resJson => setStopData(resJson));
  }, [parcel_number]);

  useEffect(() => {
    fetch(`http://${config.server_host}:${config.server_port}/nearby_incidents/${encodeURIComponent(parcel_number)}?radius_meters=${radius}`)
      .then(res => res.json())
      .then(resJson => setIncidentData(resJson.map(row => ({ id: row.offense_category, ...row }))));
  }, [parcel_number, radius]);

  const found = propertyData && Object.keys(propertyData).length > 0;
  const totalViolations = violationData.reduce((sum, row) => sum + row.violation_count, 0);
  const totalIncidents = incidentData.reduce((sum, row) => sum + row.incident_count, 0);
  const distanceLabel = radius === '500' ? '500 m' : radius === '2000' ? '2 km' : '1 km';

  const incidentColumns = [
    { field: 'frequency_rank', headerName: 'Rank', width: 90 },
    { field: 'offense_category', headerName: 'Type of crime', flex: 1 },
    { field: 'incident_count', headerName: 'Reports', width: 130 },
    { field: 'avg_distance_meters', headerName: 'Avg. distance (m)', width: 170 },
  ];

  return (
    <main className='page'>
      <div className='section-heading'>
        <div>
          <p className='eyebrow'>Property report</p>
          <h2>{propertyData === null ? 'Loading…' : found ? propertyData.address_normalized : 'Property not found'}</h2>
          {found && <p className='secondary-id'>Philadelphia, PA {propertyData.zip_code} · OPA parcel #{opa}</p>}
          {found && (
            <Link className='button button-secondary compare-link' to={`/compare?a=${encodeURIComponent(parcel_number)}`}>
              Compare with another home <span aria-hidden='true'>⇄</span>
            </Link>
          )}
        </div>
        <div style={{ minWidth: 320 }} className='fields'>
          <AddressSearch key={parcel_number} label='Check another address' value={null}
            onChange={(option) => { if (option) navigate(`/properties/${encodeURIComponent(option.parcel_number)}`); }} />
        </div>
      </div>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div><p className='eyebrow'>The basics</p><h3>About this property</h3></div>
        </div>
        <div className='result-area'>
          {found
            ? <div className='result-grid'>
                <article className='property-result'>
                  <div className='result-accent amber'></div>
                  <p className='result-type'>ASSESSED MARKET VALUE</p>
                  <h3>{formatCurrency(propertyData.market_value)}</h3>
                  <p className='result-meta'>City assessment, not a listing price or rent</p>
                </article>
                <article className='property-result'>
                  <div className='result-accent teal'></div>
                  <p className='result-type'>YEAR BUILT</p>
                  <h3>{propertyData.year_built || '—'}</h3>
                  <p className='result-meta'>ZIP code {propertyData.zip_code ?? '—'}</p>
                </article>
                <article className='property-result'>
                  <div className='result-accent coral'></div>
                  <p className='result-type'>CODE VIOLATIONS SINCE 2019</p>
                  <h3>{totalViolations}</h3>
                  <p className='result-meta'>{totalIncidents} crimes reported within {distanceLabel} in 2026</p>
                </article>
              </div>
            : <p className='demo-note'>{propertyData === null ? 'Loading…' : 'We could not find this property. Try searching the address again.'}</p>}
        </div>
      </section>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div>
            <p className='eyebrow'>Code violations</p>
            <h3>What problems has the city recorded here?</h3>
            <p className='query-description'>Licenses &amp; Inspections violations at this address since January 2019, by type.</p>
          </div>
        </div>
        <div className='result-area'>
          {violationData.length
            ? (
              <div className='chart'>
                <ResponsiveContainer width='100%' height={Math.max(120, violationData.length * 42)}>
                  <BarChart data={violationData} layout='vertical' margin={{ left: 40 }}>
                    <CartesianGrid strokeDasharray='3 3' />
                    <XAxis type='number' allowDecimals={false} />
                    <YAxis type='category' dataKey='category' width={180} />
                    <Tooltip />
                    <Bar dataKey='violation_count' name='Violations' fill='#355f4a' />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )
            : <p className='demo-note'>No code violations recorded for this property since 2019.</p>}
        </div>
      </section>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div>
            <p className='eyebrow'>Code violations</p>
            <h3>How fast do problems get fixed here?</h3>
            <p className='query-description'>Average days from a violation to its resolution at this property, compared with the citywide average for the same type.</p>
          </div>
        </div>
        <div className='result-area'>
          {resolutionData.length
            ? (
              <TableContainer className='data-table'>
                <Table size='small'>
                  <TableHead>
                    <TableRow>
                      <TableCell>Type</TableCell>
                      <TableCell>Resolved violations</TableCell>
                      <TableCell>Here (days)</TableCell>
                      <TableCell>City average (days)</TableCell>
                      <TableCell>Difference (days)</TableCell>
                      <TableCell>Compared with city</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {resolutionData.map(row => (
                      <TableRow key={row.category}>
                        <TableCell>{row.category}</TableCell>
                        <TableCell>{row.violations_with_resolution_time}</TableCell>
                        <TableCell>{row.property_avg_resolution_days}</TableCell>
                        <TableCell>{row.city_avg_resolution_days}</TableCell>
                        <TableCell>{row.difference_days}</TableCell>
                        <TableCell>
                          <span className={`badge ${row.comparison === 'Above Average' ? 'badge-bad' : row.comparison === 'Below Average' ? 'badge-good' : ''}`}>{COMPARISON_LABELS[row.comparison] ?? row.comparison}</span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )
            : <p className='demo-note'>No resolved violations for this property.</p>}
        </div>
      </section>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div>
            <p className='eyebrow'>Safety</p>
            <h3>Crime reported nearby</h3>
            <p className='query-description'>Police-reported incidents in 2026 (through Oct 16) around this address, most common types first.</p>
          </div>
        </div>
        <div className='search-panel'>
          <div className='fields mode-fields'>
            <label>Distance from this home
              <select value={radius} onChange={e => setRadius(e.target.value)}>
                <option value='500'>Within 500 m (about a 6-minute walk)</option><option value='1000'>Within 1 km (about a 12-minute walk)</option><option value='2000'>Within 2 km</option>
              </select>
            </label>
          </div>
        </div>
        <div className='result-area'>
          <DataGrid
            rows={incidentData}
            columns={incidentColumns}
            pageSize={pageSize}
            rowsPerPageOptions={[5, 10, 25]}
            onPageSizeChange={(newPageSize) => setPageSize(newPageSize)}
            autoHeight
          />
        </div>
      </section>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div>
            <p className='eyebrow'>Transit</p>
            <h3>SEPTA stops near this home</h3>
            <p className='query-description'>Stops within 500 m, nearest first. Pick a stop to see every route that serves it.</p>
          </div>
        </div>
        <div className='result-area'>
          {stopData.length
            ? <div className='stop-list'>
                {stopData.map(s => (
                  <Link key={s.stop_id} className='stop-item' to={`/transit?stop_id=${encodeURIComponent(s.stop_id)}`}>
                    <strong>{s.stop_name}</strong>
                    <span>{s.distance_meters} m away · {s.routes ? `Routes ${s.routes}` : 'No routes listed'}</span>
                  </Link>
                ))}
              </div>
            : <p className='demo-note'>No SEPTA stops within 500 m of this property.</p>}
        </div>
      </section>
    </main>
  );
}
