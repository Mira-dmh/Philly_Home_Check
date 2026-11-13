import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material';
import { DataGrid } from '@mui/x-data-grid';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import { formatCurrency, formatOpaAccount } from '../helpers/formatter';
import config from '../config.json';

// Report for one parcel (like AlbumInfoPage in HW4): Q1 (basic info), Q3 (violations by category),
// Q5 (resolution time vs. city average) and Q6 (incidents nearby)
export default function PropertyInfoPage() {
  const { parcel_number } = useParams();
  const opa = formatOpaAccount(parcel_number);

  const [propertyData, setPropertyData] = useState({});
  const [violationData, setViolationData] = useState([]);
  const [resolutionData, setResolutionData] = useState([]);
  const [incidentData, setIncidentData] = useState([]);
  const [radius, setRadius] = useState('1000');
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    fetch(`http://${config.server_host}:${config.server_port}/property/${encodeURIComponent(parcel_number)}`)
      .then(res => res.json())
      .then(resJson => setPropertyData(resJson));

    fetch(`http://${config.server_host}:${config.server_port}/property_violations/${encodeURIComponent(opa)}`)
      .then(res => res.json())
      .then(resJson => setViolationData(resJson));

    fetch(`http://${config.server_host}:${config.server_port}/resolution_time/${encodeURIComponent(opa)}`)
      .then(res => res.json())
      .then(resJson => setResolutionData(resJson));
  }, [parcel_number]);

  useEffect(() => {
    fetch(`http://${config.server_host}:${config.server_port}/nearby_incidents/${encodeURIComponent(parcel_number)}?radius_meters=${radius}`)
      .then(res => res.json())
      .then(resJson => setIncidentData(resJson.map(row => ({ id: row.offense_category, ...row }))));
  }, [parcel_number, radius]);

  const found = Object.keys(propertyData).length > 0;

  const incidentColumns = [
    { field: 'frequency_rank', headerName: 'Rank', width: 90 },
    { field: 'offense_category', headerName: 'Offense category', flex: 1 },
    { field: 'incident_count', headerName: 'Incidents', width: 130 },
    { field: 'avg_distance_meters', headerName: 'Avg distance (m)', width: 170 },
  ];

  return (
    <main className='page'>
      <div className='section-heading'>
        <div>
          <p className='eyebrow'>Property report · Parcel {parcel_number}</p>
          <h2>{found ? propertyData.address_normalized : 'Property not found'}</h2>
        </div>
        <p>Violation account {opa}. Violations, resolution times and nearby incidents for this parcel.</p>
      </div>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div><p className='eyebrow'>Q1</p><h3>Basic information</h3></div>
          <span className='query-chip'>GET /property/:parcel_number</span>
        </div>
        <div className='result-area'>
          {found
            ? <div className='result-grid'>
                <article className='property-result'>
                  <div className='result-accent amber'></div>
                  <p className='result-type'>PROPERTY · {propertyData.zip_code ?? '—'}</p>
                  <h3>{propertyData.address_normalized}</h3>
                  <p className='result-meta'>Built {propertyData.year_built ?? '—'}</p>
                  <div className='result-bottom'><strong>{formatCurrency(propertyData.market_value)}</strong><span>Parcel {propertyData.parcel_number}</span></div>
                </article>
              </div>
            : <p className='demo-note'>No property with parcel number {parcel_number}.</p>}
        </div>
      </section>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div><p className='eyebrow'>Q3</p><h3>Violations by category</h3></div>
          <span className='query-chip'>GET /property_violations/:opa_account_num</span>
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
            : <p className='demo-note'>No recorded violations for this property.</p>}
        </div>
      </section>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div>
            <p className='eyebrow'>Q5</p>
            <h3>Resolution time vs. city average</h3>
            <p className='query-description'>Average days from violation to resolution, per category, compared with the citywide average.</p>
          </div>
          <span className='query-chip'>GET /resolution_time/:opa_account_num</span>
        </div>
        <div className='result-area'>
          {resolutionData.length
            ? (
              <TableContainer className='data-table'>
                <Table size='small'>
                  <TableHead>
                    <TableRow>
                      <TableCell>Category</TableCell>
                      <TableCell>Resolved violations</TableCell>
                      <TableCell>Property avg (days)</TableCell>
                      <TableCell>City avg (days)</TableCell>
                      <TableCell>Difference (days)</TableCell>
                      <TableCell>Comparison</TableCell>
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
                          <span className={`badge ${row.comparison === 'Above Average' ? 'badge-bad' : row.comparison === 'Below Average' ? 'badge-good' : ''}`}>{row.comparison}</span>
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
            <p className='eyebrow'>Q6</p>
            <h3>Incidents nearby</h3>
            <p className='query-description'>Reported incidents within the radius, grouped and ranked by offense category.</p>
          </div>
          <span className='query-chip'>GET /nearby_incidents/:parcel_number</span>
        </div>
        <div className='search-panel'>
          <div className='fields mode-fields'>
            <label>Search radius
              <select value={radius} onChange={e => setRadius(e.target.value)}>
                <option value='500'>500 meters</option><option value='1000'>1 kilometer</option><option value='2000'>2 kilometers</option>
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
    </main>
  );
}
