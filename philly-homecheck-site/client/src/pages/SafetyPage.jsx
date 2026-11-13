import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DataGrid } from '@mui/x-data-grid';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import { formatNumber } from '../helpers/formatter';
import config from '../config.json';

const COLORS = ['#355f4a', '#e7745f', '#f2be63', '#7eb9af', '#17251f'];

// Q4 (incident categories by year, starting from a date) and a shortcut to Q6 for one parcel
export default function SafetyPage() {
  const navigate = useNavigate();
  const [startDate, setStartDate] = useState('2026-01-01');
  const [data, setData] = useState([]);
  const [pageSize, setPageSize] = useState(10);
  const [parcel, setParcel] = useState('33185300');

  const search = (date) => {
    fetch(`http://${config.server_host}:${config.server_port}/incident_categories?start_date=${encodeURIComponent(date)}`)
      .then(res => {
        if (!res.ok) {
          throw new Error('Search request failed');
        }
        return res.json();
      })
      .then(resJson => setData(resJson.map(row => ({ id: `${row.year}-${row.offense_category}`, ...row }))))
      .catch(err => {
        console.error(err);
        alert('Unable to load incidents. Please check the date and try again.');
      });
  };

  useEffect(() => {
    search(startDate);
  }, []);

  // pivot for the chart: one bar group per category (top 10 by total), one bar per year
  const years = [...new Set(data.map(r => r.year))].sort();
  const totals = {};
  data.forEach(r => { totals[r.offense_category] = (totals[r.offense_category] ?? 0) + r.incident_count; });
  const topCategories = Object.keys(totals).sort((a, b) => totals[b] - totals[a]).slice(0, 10);
  const chartData = topCategories.map(category => {
    const entry = { category };
    data.filter(r => r.offense_category === category).forEach(r => { entry[r.year] = r.incident_count; });
    return entry;
  });

  const columns = [
    { field: 'year', headerName: 'Year', width: 100 },
    { field: 'offense_category', headerName: 'Offense category', flex: 1 },
    { field: 'incident_count', headerName: 'Incidents', width: 150, renderCell: (params) => formatNumber(params.value) },
  ];

  return (
    <main className='page'>
      <div className='section-heading'>
        <div>
          <p className='eyebrow'>Safety</p>
          <h2>How incidents change over time.</h2>
        </div>
        <p>Reported incidents by year and offense category, plus a ranked view around any parcel.</p>
      </div>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div><p className='eyebrow'>Q4</p><h3>Incident categories by year</h3></div>
          <span className='query-chip'>GET /incident_categories</span>
        </div>
        <form className='search-panel' onSubmit={(e) => { e.preventDefault(); search(startDate); }}>
          <div className='fields mode-fields'>
            <label>Incidents on or after<input type='date' value={startDate} onChange={e => setStartDate(e.target.value)} /></label>
          </div>
          <button className='button button-primary search-button' type='submit'>Run query <span aria-hidden='true'>→</span></button>
        </form>
        <div className='result-area'>
          {chartData.length > 0 && (
            <div className='chart'>
              <p className='chart-title'>Top {chartData.length} categories</p>
              <ResponsiveContainer width='100%' height={chartData.length * 44 + 60}>
                <BarChart data={chartData} layout='vertical' margin={{ left: 60 }}>
                  <CartesianGrid strokeDasharray='3 3' />
                  <XAxis type='number' tickFormatter={formatNumber} />
                  <YAxis type='category' dataKey='category' width={200} />
                  <Tooltip formatter={formatNumber} />
                  <Legend />
                  {years.map((y, i) => <Bar key={y} dataKey={y} name={String(y)} fill={COLORS[i % COLORS.length]} />)}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <DataGrid
            rows={data}
            columns={columns}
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
            <p className='eyebrow'>Q6</p>
            <h3>Incidents near a property</h3>
            <p className='query-description'>Opens the property report, which ranks offense categories within 1 km (adjustable).</p>
          </div>
          <span className='query-chip'>GET /nearby_incidents/:parcel_number</span>
        </div>
        <form className='search-panel' onSubmit={(e) => { e.preventDefault(); navigate(`/properties/${encodeURIComponent(parcel.trim())}`); }}>
          <div className='fields mode-fields'>
            <label>Parcel number<input value={parcel} onChange={e => setParcel(e.target.value)} /></label>
          </div>
          <button className='button button-primary search-button' type='submit'>Open report <span aria-hidden='true'>→</span></button>
        </form>
      </section>
    </main>
  );
}
