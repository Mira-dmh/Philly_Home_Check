import { useEffect, useState } from 'react';
import { Box, Button, Modal } from '@mui/material';
import { ResponsiveContainer, BarChart, Bar, Cell, XAxis, YAxis, Tooltip } from 'recharts';
import { NavLink } from 'react-router-dom';

import { CHART_COLORS, formatCurrency, formatOpaAccount } from '../helpers/formatter';
import { API_URL } from '../helpers/api';

// PropertyCard is a modal (like SongCard in HW4). Whether it is open is handled by the parent
// component, since it depends on the state (selectedParcel) of the parent.
// It shows the property's basic information (Q1) and its violations by category (Q3).
export default function PropertyCard({ parcelNumber, handleClose }) {
  const [propertyData, setPropertyData] = useState({});
  const [violationData, setViolationData] = useState([]);

  useEffect(() => {
    fetch(`${API_URL}/property/${encodeURIComponent(parcelNumber)}`)
      .then(res => (res.ok ? res.json() : {}))
      .then(resJson => setPropertyData(resJson));

    fetch(`${API_URL}/property_violations/${encodeURIComponent(formatOpaAccount(parcelNumber))}`)
      .then(res => res.json())
      .then(resJson => setViolationData(Array.isArray(resJson) ? resJson : []));
  }, [parcelNumber]);

  const display = value => {
    if (value == null || value === '') return 'N/A';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (typeof value === 'object') {
      // Do not show raw GeoJSON or internal identifiers to users
      return 'Recorded';
    }
    return String(value);
  };

  // User-facing fields only — no parcel numbers, owner names, or raw geography
  const sections = [
    ['Building information', ['category_code_description', 'year_built', 'census_tract', 'total_livable_area', 'total_area', 'number_of_bedrooms', 'number_of_bathrooms']],
    ['Property valuation', ['market_value']],
  ];
  const labels = {
    category_code_description: 'Property type',
    market_value: 'Assessed market value',
    total_livable_area: 'Total livable area (sq ft)',
    total_area: 'Total area (sq ft)',
    year_built: 'Year built',
    census_tract: 'Census tract',
    number_of_bedrooms: 'Bedrooms',
    number_of_bathrooms: 'Bathrooms',
  };

  return (
    <Modal
      open={true}
      onClose={handleClose}
      aria-labelledby='property-detail-title'
      style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}
    >
      <Box className='modal-card'>
        <p className='eyebrow'>Philadelphia, PA {display(propertyData.zip_code)}</p>
        <h2 id='property-detail-title'>{display(propertyData.address_normalized)}</h2>
        {sections.map(([title, fields]) => (
          <section className='property-detail-section' key={title}>
            <h3>{title}</h3>
            <dl className='property-detail-fields'>
              {fields.filter(field => field in propertyData).map(field => (
                <div key={field}>
                  <dt>{labels[field] ?? field.replaceAll('_', ' ')}</dt>
                  <dd>{field === 'market_value' && propertyData[field] != null ? formatCurrency(propertyData[field]) : display(propertyData[field])}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <p className='chart-title'>Code violations since 2019, by type</p>
        {violationData.length
          ? (
            <ResponsiveContainer height={Math.max(120, violationData.length * 40)}>
              <BarChart data={violationData} layout='vertical' margin={{ left: 40 }}>
                <XAxis type='number' allowDecimals={false} stroke='#16122b' fontSize={12} />
                <YAxis type='category' dataKey='category' width={160} stroke='#16122b' fontSize={12} />
                <Tooltip cursor={{ fill: 'rgba(22, 18, 43, 0.06)' }} />
                <Bar dataKey='violation_count' name='Violations' fill='#ffc933' radius={[0, 10, 10, 0]} barSize={24}>
                  {violationData.map((row, i) => <Cell key={row.category} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )
          : <p className='demo-note'>No code violations recorded since 2019.</p>}
        <Box className='modal-actions'>
          <NavLink className='button button-primary' to={`/properties/${encodeURIComponent(parcelNumber)}`} onClick={handleClose}>Full report</NavLink>
          <Button onClick={handleClose}>Close</Button>
        </Box>
      </Box>
    </Modal>
  );
}
