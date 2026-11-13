import { useState } from 'react';
import { Link } from '@mui/material';
import { useNavigate } from 'react-router-dom';

import AddressSearch from '../components/AddressSearch';
import LazyTable from '../components/LazyTable';
import PropertyCard from '../components/PropertyCard';
import { formatCurrency } from '../helpers/formatter';
import config from '../config.json';

// Look up one home by address (auxiliary /search_properties -> property report, which runs Q1)
// and browse homes by ZIP code + assessed value range (Q2, lazily paginated)
export default function PropertiesPage() {
  const navigate = useNavigate();
  const [selectedParcel, setSelectedParcel] = useState(null);

  const [home, setHome] = useState(null);
  const [zip, setZip] = useState('19104');
  const [minValue, setMinValue] = useState('150000');
  const [maxValue, setMaxValue] = useState('700000');
  const [route, setRoute] = useState(`http://${config.server_host}:${config.server_port}/properties?zip_code=19104&min_value=150000&max_value=700000`);

  const search = (e) => {
    e.preventDefault();
    setRoute(`http://${config.server_host}:${config.server_port}/properties?zip_code=${encodeURIComponent(zip)}` +
      `&min_value=${encodeURIComponent(minValue)}&max_value=${encodeURIComponent(maxValue)}`);
  };

  const openReport = (option) => {
    if (option) navigate(`/properties/${encodeURIComponent(option.parcel_number)}`);
  };

  const columns = [
    { field: 'address_normalized', headerName: 'Address', renderCell: (row) => (
      <Link component='button' onClick={() => setSelectedParcel(row.parcel_number)}>{row.address_normalized || 'N/A'}</Link>
    ) },
    { field: 'parcel_number', headerName: 'Parcel number' },
    { field: 'zip_code', headerName: 'ZIP code' },
    { field: 'category_code_description', headerName: 'Property type' },
    { field: 'market_value', headerName: 'Market value', renderCell: (row) => row.market_value == null ? 'N/A' : formatCurrency(row.market_value) },
    { field: 'number_of_bedrooms', headerName: 'Bedrooms' },
    { field: 'number_of_bathrooms', headerName: 'Bathrooms' },
    { field: 'year_built', headerName: 'Year built' },
    { field: 'total_livable_area', headerName: 'Total area (sq ft)', renderCell: row => row.total_livable_area ?? row.total_area ?? 'N/A' },
    { field: 'census_tract', headerName: 'Census tract' },
  ];

  return (
    <main className='page'>
      {selectedParcel && <PropertyCard parcelNumber={selectedParcel} handleClose={() => setSelectedParcel(null)} />}
      <div className='section-heading'>
        <div>
          <p className='eyebrow'>Homes</p>
          <h2>Find a home by address, place and price.</h2>
        </div>
        <p>Look up a specific address, or browse homes in a ZIP code within your budget and open any of them for a full report.</p>
      </div>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div>
            <p className='eyebrow'>Look up a home</p>
            <h3>Search an address</h3>
            <p className='query-description'>Start typing a street address and pick it from the list to open its property report.</p>
          </div>
        </div>
        <form className='search-panel' onSubmit={(e) => { e.preventDefault(); openReport(home); }}>
          <div className='fields mode-fields'>
            <AddressSearch label='Address' value={home} onChange={(option) => { setHome(option); openReport(option); }} />
          </div>
          <button className='button button-primary search-button' type='submit' disabled={!home}>Open report <span aria-hidden='true'>→</span></button>
        </form>
      </section>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div>
            <p className='eyebrow'>Browse</p>
            <h3>Homes in a ZIP code within your budget</h3>
            <p className='query-description'>Uses the city’s assessed market value (not a listing price or rent), highest first. Click an address for a quick look.</p>
          </div>
        </div>
        <form className='search-panel' onSubmit={search}>
          <div className='fields mode-fields'>
            <label>ZIP code<input value={zip} onChange={e => setZip(e.target.value)} inputMode='numeric' maxLength={5} /></label>
            <label>Lowest price ($)<input value={minValue} onChange={e => setMinValue(e.target.value)} inputMode='numeric' /></label>
            <label>Highest price ($)<input value={maxValue} onChange={e => setMaxValue(e.target.value)} inputMode='numeric' /></label>
          </div>
          <button className='button button-primary search-button' type='submit'>Search <span aria-hidden='true'>→</span></button>
        </form>
        <div className='result-area'>
          <LazyTable route={route} columns={columns.map(col => ({ ...col, renderCell: col.renderCell ?? (row => row[col.field] === '' ? 'N/A' : row[col.field] ?? 'N/A') }))} defaultPageSize={10} rowsPerPageOptions={[10, 25, 50]} />
        </div>
      </section>
    </main>
  );
}
