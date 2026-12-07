import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DataGrid } from '@mui/x-data-grid';
import { Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import Mural from '../components/Mural';
import PosterStat from '../components/PosterStat';
import AddressSearch from '../components/AddressSearch';
import { formatNumber } from '../helpers/formatter';
import { API_URL } from '../helpers/api';
import SourceLink from '../components/SourceLink';
import { SOURCES } from '../helpers/sources';

const COLORS = ['#3257ea', '#ffc933', '#e8412b', '#0c8c6c', '#8447e0', '#ff7fb6', '#ff8b24', '#45bdf5', '#b5de3c'];
const EXAMPLE_HOME = { parcel_number: '251007000', address_normalized: '2612 E SOMERSET ST', zip_code: '19134', parcel_count: 1 };

// Q4 (crime types by year, starting from a date) and a shortcut to the property report (Q6) for an address
export default function SafetyPage() {
  const navigate = useNavigate();
  const [startDate, setStartDate] = useState('2026-01-01');
  const [data, setData] = useState([]);
  const [pageSize, setPageSize] = useState(10);
  const [home, setHome] = useState(EXAMPLE_HOME);
  const [loading, setLoading] = useState(true);

  const search = (date) => {
    setLoading(true);
    fetch(`${API_URL}/incident_categories?start_date=${encodeURIComponent(date)}`)
      .then(res => {
        if (!res.ok) {
          throw new Error('Search request failed');
        }
        return res.json();
      })
      .then(resJson => setData(resJson.map(row => ({ id: `${row.year}-${row.offense_category}`, ...row }))))
      .catch(err => {
        console.error(err);
        alert('Unable to load crime data. Please check the date and try again.');
      })
      .finally(() => setLoading(false));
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
    { field: 'offense_category', headerName: 'Type of crime', flex: 1 },
    { field: 'incident_count', headerName: 'Reports', width: 150, renderCell: (params) => formatNumber(params.value) },
  ];

  return (
    <main className='page theme-safety'>
      <div className='section-heading'>
        <Mural seed='safety' cols={4} rows={3} className='poster-mural' />
        <PosterStat dataset={2} />
        <div>
          <p className='eyebrow'>Safety</p>
          <h2>Crime reported in Philadelphia</h2>
        </div>
        <p>Police-reported incidents by type across the city, and the most common crimes near any address. Crime data covers January 1 – October 16, 2026.</p>
      </div>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div>
            <p className='eyebrow'>Near a home</p>
            <h3>Check crime around an address</h3>
            <p className='query-description'>Pick an address to open its report, which ranks the types of crime reported within 1 km (you can change the distance).</p>
          </div>
        </div>
        <form className='search-panel' onSubmit={(e) => { e.preventDefault(); if (home) navigate(`/properties/${encodeURIComponent(home.parcel_number)}`); }}>
          <div className='fields mode-fields'>
            <AddressSearch label='Address' value={home} onChange={setHome} />
          </div>
          <button className='button button-primary search-button' type='submit' disabled={!home}>See crime nearby</button>
        </form>
      </section>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div>
            <p className='eyebrow'>Citywide</p>
            <h3>Reported crimes by type and year</h3>
            <p className='query-description'>Counts every incident reported on or after the date you choose.</p>
          </div>
        </div>
        <form className='search-panel' onSubmit={(e) => { e.preventDefault(); search(startDate); }}>
          <div className='fields mode-fields'>
            <label>Reported on or after<input type='date' value={startDate} min='2026-01-01' max='2026-10-16' onChange={e => setStartDate(e.target.value)} /></label>
          </div>
          <button className='button button-primary search-button' type='submit'>Update</button>
        </form>
        <div className='result-area'>
          {chartData.length > 0 && (
            <div className='chart'>
              <p className='chart-title'>Top {chartData.length} types of crime</p>
              <ResponsiveContainer width='100%' height={chartData.length * 44 + 60}>
                <BarChart data={chartData} layout='vertical' margin={{ left: 60 }}>
                  <CartesianGrid strokeDasharray='3 3' stroke='#e6dcc6' horizontal={false} />
                  <XAxis type='number' tickFormatter={formatNumber} stroke='#16122b' fontSize={12} />
                  <YAxis type='category' dataKey='category' width={200} stroke='#16122b' fontSize={12} />
                  <Tooltip formatter={formatNumber} cursor={{ fill: 'rgba(22, 18, 43, 0.06)' }} />
                  {years.length > 1 && <Legend />}
                  {years.map((y, i) => (
                    <Bar key={y} dataKey={y} name={String(y)} fill={COLORS[i % COLORS.length]} radius={[0, 10, 10, 0]}>
                      {/* with a single year, give every crime type its own color */}
                      {years.length === 1 && chartData.map((entry, j) => <Cell key={entry.category} fill={COLORS[j % COLORS.length]} />)}
                    </Bar>
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <DataGrid
            rows={data}
            loading={loading}
            columns={columns}
            pageSize={pageSize}
            rowsPerPageOptions={[5, 10, 25]}
            onPageSizeChange={(newPageSize) => setPageSize(newPageSize)}
            autoHeight
          />
          <SourceLink href={SOURCES.crime.href}>{SOURCES.crime.label}</SourceLink>
        </div>
      </section>
    </main>
  );
}
