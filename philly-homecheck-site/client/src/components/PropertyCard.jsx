import { useEffect, useState } from 'react';
import { Box, Button, Modal } from '@mui/material';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import { NavLink } from 'react-router-dom';

import { formatCurrency, formatOpaAccount } from '../helpers/formatter';
import config from '../config.json';

// PropertyCard is a modal (like SongCard in HW4). Whether it is open is handled by the parent
// component, since it depends on the state (selectedParcel) of the parent.
// It shows the property's basic information (Q1) and its violations by category (Q3).
export default function PropertyCard({ parcelNumber, handleClose }) {
  const [propertyData, setPropertyData] = useState({});
  const [violationData, setViolationData] = useState([]);

  useEffect(() => {
    fetch(`http://${config.server_host}:${config.server_port}/property/${encodeURIComponent(parcelNumber)}`)
      .then(res => res.json())
      .then(resJson => setPropertyData(resJson));

    fetch(`http://${config.server_host}:${config.server_port}/property_violations/${encodeURIComponent(formatOpaAccount(parcelNumber))}`)
      .then(res => res.json())
      .then(resJson => setViolationData(resJson));
  }, [parcelNumber]);

  const display = value => {
    if (value == null || value === '') return 'N/A';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (typeof value === 'object') {
      if (value.type === 'Point') return `Longitude: ${value.coordinates[0]}, Latitude: ${value.coordinates[1]}`;
      return JSON.stringify(value);
    }
    return String(value);
  };
  const sections = [
    ['Property Identification', ['parcel_number', 'location', 'address_normalized', 'zip_code', 'census_tract', 'owner_1', 'owner_2']],
    ['Building Information', ['category_code_description', 'category_code', 'building_code', 'building_code_description', 'zoning', 'year_built', 'building_age', 'total_livable_area', 'total_area', 'number_of_bedrooms', 'number_of_bathrooms', 'is_residential']],
    ['Property Valuation', ['market_value']],
    ['Geographic Information', ['longitude', 'latitude', 'geom', 'gis_point', 'geog']],
  ];
  const labels = { category_code_description: 'Property type', market_value: 'Assessed market value', total_livable_area: 'Total livable area (sq ft)', total_area: 'Total area (sq ft)', geom: 'Spatial location', gis_point: 'Spatial location', geog: 'Spatial location' };
  const known = new Set(sections.flatMap(([, fields]) => fields));
  const additional = Object.keys(propertyData).filter(field => !known.has(field));
  if (additional.length) sections.push(['Additional Attributes', additional]);

  return (
    <Modal
      open={true}
      onClose={handleClose}
      aria-labelledby='property-detail-title'
      style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}
    >
      <Box className='modal-card'>
        <p className='eyebrow'>Parcel {parcelNumber} · ZIP {display(propertyData.zip_code)}</p>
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
                <XAxis type='number' allowDecimals={false} />
                <YAxis type='category' dataKey='category' width={160} />
                <Tooltip />
                <Bar dataKey='violation_count' name='Violations' fill='#355f4a' />
              </BarChart>
            </ResponsiveContainer>
          )
          : <p className='demo-note'>No code violations recorded since 2019.</p>}
        <Box style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16 }}>
          <NavLink className='button button-primary' to={`/properties/${encodeURIComponent(parcelNumber)}`} onClick={handleClose}>Full report <span aria-hidden='true'>→</span></NavLink>
          <Button onClick={handleClose}>Close</Button>
        </Box>
      </Box>
    </Modal>
  );
}
