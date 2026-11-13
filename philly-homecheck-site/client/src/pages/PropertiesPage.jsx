import { useState } from 'react';
import { Link } from '@mui/material';
import { useNavigate } from 'react-router-dom';

import LazyTable from '../components/LazyTable';
import PropertyCard from '../components/PropertyCard';
import { formatCurrency } from '../helpers/formatter';
import config from '../config.json';

// Q1 (look up one parcel) and Q2 (search by ZIP code + market value range, lazily paginated)
export default function PropertiesPage() {
  const navigate = useNavigate();
  const [selectedParcel, setSelectedParcel] = useState(null);

  const [parcel, setParcel] = useState('33185300');
  const [zip, setZip] = useState('19104');
  const [minValue, setMinValue] = useState('150000');
  const [maxValue, setMaxValue] = useState('700000');
  const [route, setRoute] = useState(`http://${config.server_host}:${config.server_port}/properties?zip_code=19104&min_value=150000&max_value=700000`);

  const search = (e) => {
    e.preventDefault();
    setRoute(`http://${config.server_host}:${config.server_port}/properties?zip_code=${encodeURIComponent(zip)}` +
      `&min_value=${encodeURIComponent(minValue)}&max_value=${encodeURIComponent(maxValue)}`);
  };

  const columns = [
    { field: 'address_normalized', headerName: 'Address', renderCell: (row) => (
      <Link component='button' onClick={() => setSelectedParcel(row.parcel_number)}>{row.address_normalized}</Link>
    ) },
    { field: 'parcel_number', headerName: 'Parcel' },
    { field: 'market_value', headerName: 'Market value', renderCell: (row) => formatCurrency(row.market_value) },
    { field: 'number_of_bedrooms', headerName: 'Bedrooms' },
    { field: 'number_of_bathrooms', headerName: 'Bathrooms' },
  ];

  return (
    <main className='page'>
      {selectedParcel && <PropertyCard parcelNumber={selectedParcel} handleClose={() => setSelectedParcel(null)} />}
      <div className='section-heading'>
        <div>
          <p className='eyebrow'>Properties</p>
          <h2>Find a home by place and price.</h2>
        </div>
        <p>Search OPA property records by ZIP code and assessed market value, then open any parcel for its full report.</p>
      </div>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div><p className='eyebrow'>Q1</p><h3>Look up a parcel</h3></div>
          <span className='query-chip'>GET /property/:parcel_number</span>
        </div>
        <form className='search-panel' onSubmit={(e) => { e.preventDefault(); navigate(`/properties/${encodeURIComponent(parcel.trim())}`); }}>
          <div className='fields mode-fields'>
            <label>Parcel number<input value={parcel} onChange={e => setParcel(e.target.value)} /></label>
          </div>
          <button className='button button-primary search-button' type='submit'>Open report <span aria-hidden='true'>→</span></button>
        </form>
      </section>

      <section className='query-panel'>
        <div className='query-panel-head'>
          <div>
            <p className='eyebrow'>Q2</p>
            <h3>Properties in a ZIP code within a price range</h3>
            <p className='query-description'>Sorted by market value, highest first. Click an address for a quick look.</p>
          </div>
          <span className='query-chip'>GET /properties</span>
        </div>
        <form className='search-panel' onSubmit={search}>
          <div className='fields mode-fields'>
            <label>ZIP code<input value={zip} onChange={e => setZip(e.target.value)} inputMode='numeric' maxLength={5} /></label>
            <label>Minimum value<input value={minValue} onChange={e => setMinValue(e.target.value)} inputMode='numeric' /></label>
            <label>Maximum value<input value={maxValue} onChange={e => setMaxValue(e.target.value)} inputMode='numeric' /></label>
          </div>
          <button className='button button-primary search-button' type='submit'>Run search <span aria-hidden='true'>→</span></button>
        </form>
        <div className='result-area'>
          <LazyTable route={route} columns={columns} defaultPageSize={10} rowsPerPageOptions={[10, 25, 50]} />
        </div>
      </section>
    </main>
  );
}
