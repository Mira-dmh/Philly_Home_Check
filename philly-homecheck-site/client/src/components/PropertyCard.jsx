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

  return (
    <Modal
      open={true}
      onClose={handleClose}
      style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}
    >
      <Box className='modal-card'>
        <p className='eyebrow'>Philadelphia, PA {propertyData.zip_code ?? ''}</p>
        <h2>{propertyData.address_normalized ?? 'Loading…'}</h2>
        <p>Assessed market value: <strong>{formatCurrency(propertyData.market_value)}</strong></p>
        <p>Year built: {propertyData.year_built ?? '—'}</p>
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
