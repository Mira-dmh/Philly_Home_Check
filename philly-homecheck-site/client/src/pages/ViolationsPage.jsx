import { useState } from 'react';
import { Link } from '@mui/material';
import { DataGrid } from '@mui/x-data-grid';

import LazyTable from '../components/LazyTable';
import PropertyCard from '../components/PropertyCard';
import { formatDate, formatNumber } from '../helpers/formatter';
import config from '../config.json';

// Q10 (open violations for an address) and Q7 (above-average violation properties near SEPTA)
export default function ViolationsPage() {
  const [selectedParcel, setSelectedParcel] = useState(null);
  const [address, setAddress] = useState('5400 LINDBERGH BLVD');
  const [data, setData] = useState([]);
  const [searched, setSearched] = useState(false);
  const [pageSize, setPageSize] = useState(10);

  const search = (e) => {
    e.preventDefault();
    fetch(`http://${config.server_host}:${config.server_port}/open_violations?address=${encodeURIComponent(address)}`)
      .then(res => {
        if (!res.ok) {
          throw new Error('Search request failed');
        }
        return res.json();
      })
      .then(resJson => {
        setData(resJson.map(row => ({ id: `${row.parcel_number}-${row.category}`, ...row })));
        setSearched(true);
      })
      .catch(err => {
        console.error(err);
        alert('Unable to search open violations. Please enter an address and try again.');
      });
  };

  const openColumns = [
    { field: 'address_normalized', headerName: 'Address', flex: 1, renderCell: (params) => (
      <Link component='button' onClick={() => setSelectedParcel(params.row.parcel_number)}>{params.value}</Link>
    ) },
    { field: 'category', headerName: 'Category', flex: 1 },
    { field: 'open_violation_count', headerName: 'Open violations', width: 150 },
    { field: 'oldest_violation_date', headerName: 'Oldest violation', width: 180, renderCell: (params) => formatDate(params.value) },
    { field: 'oldest_violation_age_days', headerName: 'Days open', width: 120 },
  ];

  const transitColumns = [
    { field: 'address_normalized', headerName: 'Address', renderCell: (row) => (
      <Link component='button' onClick={() => setSelectedParcel(row.parcel_number)}>{row.address_normalized}</Link>
    ) },
    { field: 'parcel_number', headerName: 'Parcel' },
    { field: 'violation_count', headerName: 'Violations', renderCell: (row) => formatNumber(row.violation_count) },
    { field: 'nearby_stop_count', headerName: 'Stops within 500 m' },
    { field: 'nearest_stop_meters', headerName: 'Nearest stop (m)' },
  ];

  return (
    <main className='page'>
      {selectedParcel && <PropertyCard parcelNumber={selectedParcel} handleClose={() => setSelectedParcel(null)} />}
      <div className='section-heading'>
        <div>
          <p className='eyebrow'>Code violations</p>
          <h2>What is still open, and where.</h2>
        </div>
        <p>Open violations for one address, and the properties with the most violations that sit close to transit.</p>
      </div>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div>
            <p className='eyebrow'>Q10</p>
            <h3>Open violations at an address</h3>
            <p className='query-description'>Exact address match (case and surrounding spaces ignored), e.g. 912 S 58TH ST.</p>
          </div>
          <span className='query-chip'>GET /open_violations</span>
        </div>
        <form className='search-panel' onSubmit={search}>
          <div className='fields mode-fields'>
            <label>Address<input value={address} onChange={e => setAddress(e.target.value)} /></label>
          </div>
          <button className='button button-primary search-button' type='submit'>Run query <span aria-hidden='true'>→</span></button>
        </form>
        <div className='result-area'>
          {searched
            ? (data.length
              ? <DataGrid rows={data} columns={openColumns} pageSize={pageSize} rowsPerPageOptions={[5, 10, 25]}
                  onPageSizeChange={(newPageSize) => setPageSize(newPageSize)} autoHeight />
              : <p className='demo-note'>No open violations found for that address.</p>)
            : <p className='demo-note'>Enter an address and run the query.</p>}
        </div>
      </section>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div>
            <p className='eyebrow'>Q7</p>
            <h3>High-violation properties with a SEPTA stop within 500 m</h3>
            <p className='query-description'>Properties with above-average violation counts. This scans the whole city, so the first load takes about 20 seconds; later pages are cached by the server.</p>
          </div>
          <span className='query-chip'>GET /high_violation_properties</span>
        </div>
        <div className='result-area'>
          <LazyTable route={`http://${config.server_host}:${config.server_port}/high_violation_properties`} columns={transitColumns}
            defaultPageSize={10} rowsPerPageOptions={[10, 25, 50]} />
        </div>
      </section>
    </main>
  );
}
