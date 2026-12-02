import { useEffect, useState } from 'react';
import { Link } from '@mui/material';
import { NavLink } from 'react-router-dom';
import { DataGrid } from '@mui/x-data-grid';

import Mural from '../components/Mural';
import PosterStat from '../components/PosterStat';
import AddressSearch from '../components/AddressSearch';
import LazyTable from '../components/LazyTable';
import PropertyCard from '../components/PropertyCard';
import { formatDate, formatNumber } from '../helpers/formatter';
import { API_URL } from '../helpers/api';
import SourceLink from '../components/SourceLink';
import { SOURCES } from '../helpers/sources';

const EXAMPLE_HOME = { parcel_number: '886760975', address_normalized: '5400 LINDBERGH BLVD', zip_code: '19143', parcel_count: 1 };

// Q10 (open violations at an address picked with the address autocomplete) and
// Q7 (properties with above-average violation counts near SEPTA)
export default function ViolationsPage() {
  const [selectedParcel, setSelectedParcel] = useState(null);
  const [home, setHome] = useState(EXAMPLE_HOME);
  const [searchedHome, setSearchedHome] = useState(null);
  const [data, setData] = useState([]);
  const [pageSize, setPageSize] = useState(10);

  const search = (option) => {
    if (!option) return;
    fetch(`${API_URL}/open_violations?address=${encodeURIComponent(option.address_normalized)}`)
      .then(res => {
        if (!res.ok) {
          throw new Error('Search request failed');
        }
        return res.json();
      })
      .then(resJson => {
        setData(resJson.map(row => ({ id: `${row.parcel_number}-${row.category}`, ...row })));
        setSearchedHome(option);
      })
      .catch(err => {
        console.error(err);
        alert('Unable to search open violations. Please pick an address and try again.');
      });
  };

  // show the example address when the page first loads
  useEffect(() => {
    search(EXAMPLE_HOME);
  }, []);

  const openColumns = [
    { field: 'category', headerName: 'Type of violation', flex: 1 },
    { field: 'open_violation_count', headerName: 'Still open', width: 130 },
    { field: 'oldest_violation_date', headerName: 'Oldest one recorded', width: 200, renderCell: (params) => formatDate(params.value) },
    { field: 'oldest_violation_age_days', headerName: 'Days open', width: 120, renderCell: (params) => formatNumber(params.value) },
  ];

  const transitColumns = [
    { field: 'address_normalized', headerName: 'Address', renderCell: (row) => (
      <Link component='button' onClick={() => setSelectedParcel(row.parcel_number)}>{row.address_normalized}</Link>
    ) },
    { field: 'violation_count', headerName: 'Violations since 2019', renderCell: (row) => formatNumber(row.violation_count) },
    { field: 'nearby_stop_count', headerName: 'SEPTA stops within 500 m' },
    { field: 'nearest_stop_meters', headerName: 'Nearest stop (m)' },
  ];

  return (
    <main className='page theme-violations'>
      {selectedParcel && <PropertyCard parcelNumber={selectedParcel} handleClose={() => setSelectedParcel(null)} />}
      <div className='section-heading'>
        <Mural seed='violations' cols={4} rows={3} className='poster-mural' />
        <PosterStat dataset={1} />
        <div>
          <p className='eyebrow'>Code violations</p>
          <h2>Open code violations</h2>
        </div>
        <p>City Licenses &amp; Inspections violations recorded from January 2019 to October 17, 2026.</p>
      </div>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div>
            <p className='eyebrow'>At an address</p>
            <h3>Open violations at an address</h3>
            <p className='query-description'>Violations the city still lists as open, by type, with how long the oldest one has been open.</p>
          </div>
        </div>
        <form className='search-panel' onSubmit={(e) => { e.preventDefault(); search(home); }}>
          <div className='fields mode-fields'>
            <AddressSearch label='Address' value={home} onChange={(option) => { setHome(option); search(option); }} />
          </div>
          <button className='button button-primary search-button' type='submit' disabled={!home}>Check violations</button>
        </form>
        <div className='result-area'>
          {searchedHome
            ? (data.length
              ? <DataGrid rows={data} columns={openColumns} pageSize={pageSize} rowsPerPageOptions={[5, 10, 25]}
                  onPageSizeChange={(newPageSize) => setPageSize(newPageSize)} autoHeight />
              : <p className='demo-note'>No open violations found for {searchedHome.address_normalized}.</p>)
            : <p className='demo-note'>Pick an address to see its open violations.</p>}
          {searchedHome && (
            <p className='demo-note'>
              <NavLink to={`/properties/${encodeURIComponent(searchedHome.parcel_number)}`}>See the full report for {searchedHome.address_normalized}</NavLink>
            </p>
          )}
        </div>
      </section>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div>
            <p className='eyebrow'>Citywide</p>
            <h3>Properties with many violations close to transit</h3>
            <p className='query-description'>Properties with more violations than the city average that have a SEPTA stop within 500 m, most violations first. Counts are precomputed for the whole city, so the list loads in under a second.</p>
          </div>
        </div>
        <div className='result-area'>
          <LazyTable route={`${API_URL}/high_violation_properties`} columns={transitColumns}
            defaultPageSize={10} rowsPerPageOptions={[10, 25, 50]} />
          <SourceLink href={SOURCES.violations.href}>{SOURCES.violations.label}</SourceLink>
        </div>
      </section>
    </main>
  );
}
