import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CircularProgress, Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material';

import Mural from '../components/Mural';
import AddressSearch from '../components/AddressSearch';
import { formatCurrency, formatDate, formatNumber } from '../helpers/formatter';
import { API_URL } from '../helpers/api';

const api = API_URL;

// 0 bedrooms / bathrooms in the OPA data means "not recorded", not a studio
const countOrMissing = (v) => (v === null || v === undefined || Number(v) === 0 ? null : Number(v));

// Rows of the comparison table. better: 'lower' / 'higher' marks which value is better for a
// homebuyer; rows without it (value, year built) are shown side by side without a winner.
const ROWS = [
  {
    label: 'Assessed market value',
    help: 'City assessment, not a listing price',
    value: r => r.market_value,
    show: r => formatCurrency(r.market_value),
  },
  {
    label: 'Year built',
    value: r => (r.year_built ? r.year_built : null),
    show: r => r.year_built || 'Not recorded',
  },
  {
    label: 'Bedrooms',
    value: r => countOrMissing(r.number_of_bedrooms),
    show: r => countOrMissing(r.number_of_bedrooms) ?? 'Not recorded',
    better: 'higher',
  },
  {
    label: 'Bathrooms',
    value: r => countOrMissing(r.number_of_bathrooms),
    show: r => countOrMissing(r.number_of_bathrooms) ?? 'Not recorded',
    better: 'higher',
  },
  {
    label: 'Code violations since 2019',
    help: 'Licenses & Inspections violations recorded at this address',
    value: r => r.total_violations,
    show: r => formatNumber(r.total_violations),
    sub: r => (r.latest_violation_date ? `Most recent: ${formatDate(r.latest_violation_date)}` : 'None on record'),
    better: 'lower',
  },
  {
    label: 'Violations still open',
    help: 'Problems the city has not marked as resolved',
    value: r => r.open_violations,
    show: r => formatNumber(r.open_violations),
    better: 'lower',
  },
  {
    label: 'Average days to fix a violation',
    help: 'Lower means problems get resolved faster',
    value: r => r.avg_resolution_days,
    show: r => (r.avg_resolution_days === null ? 'No resolved violations' : `${formatNumber(r.avg_resolution_days)} days`),
    sub: r => `City average: ${formatNumber(r.city_avg_resolution_days)} days`,
    better: 'lower',
  },
  {
    label: 'Crimes reported within 1 km',
    help: 'Police-reported incidents in 2026 (through Oct 16), about a 12-minute walk',
    value: r => r.incidents_within_1km,
    show: r => (r.incidents_within_1km === null ? 'Location unknown' : formatNumber(r.incidents_within_1km)),
    sub: r => (r.top_offense_category ? `Most common: ${r.top_offense_category} (${formatNumber(r.top_offense_count)})` : null),
    better: 'lower',
  },
  {
    label: 'SEPTA stops within 500 m',
    help: 'About a 6-minute walk',
    value: r => r.stops_within_500m,
    show: r => (r.stops_within_500m === null ? 'Location unknown' : formatNumber(r.stops_within_500m)),
    better: 'higher',
  },
  {
    label: 'Nearest SEPTA stop',
    value: r => r.nearest_stop_meters,
    show: r => (r.nearest_stop_meters === null ? '—' : `${formatNumber(r.nearest_stop_meters)} m away`),
    sub: r => r.nearest_stop_name,
    better: 'lower',
  },
];

// 'A', 'B', or null (tie, no winner for this row, or a value is missing)
const winner = (row, a, b) => {
  if (!row.better) return null;
  const va = row.value(a);
  const vb = row.value(b);
  if (va === null || va === undefined || vb === null || vb === undefined || va === vb) return null;
  return (row.better === 'lower') === (va < vb) ? 'A' : 'B';
};

// Look up the address for a parcel in the URL (e.g. when coming from a property report)
const loadOption = (parcel) => fetch(`${api}/property/${encodeURIComponent(parcel)}`)
  .then(res => res.json())
  .then(p => (p && p.parcel_number
    ? { parcel_number: p.parcel_number, address_normalized: p.address_normalized, zip_code: p.zip_code, parcel_count: 1 }
    : null))
  .catch(() => null);

// Compare two homes side by side (Q11, GET /compare_properties). Users pick both homes by
// address; the URL keeps the parcel numbers (/compare?a=...&b=...) so a comparison can be shared.
export default function ComparePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [homeA, setHomeA] = useState(null);
  const [homeB, setHomeB] = useState(null);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const parcelA = searchParams.get('a');
  const parcelB = searchParams.get('b');

  // keep the two search boxes in sync with the URL
  useEffect(() => {
    if (!parcelA) setHomeA(null);
    else if (homeA?.parcel_number !== parcelA) loadOption(parcelA).then(setHomeA);
    if (!parcelB) setHomeB(null);
    else if (homeB?.parcel_number !== parcelB) loadOption(parcelB).then(setHomeB);
  }, [parcelA, parcelB]);

  useEffect(() => {
    setRows(null);
    setError('');
    if (!parcelA || !parcelB) return;
    if (parcelA === parcelB) {
      setError('Pick two different homes to compare.');
      return;
    }
    setLoading(true);
    fetch(`${api}/compare_properties?parcel_a=${encodeURIComponent(parcelA)}&parcel_b=${encodeURIComponent(parcelB)}`)
      .then(res => res.json())
      .then(resJson => {
        if (Array.isArray(resJson) && resJson.length === 2) setRows(resJson);
        else setError(resJson.error ?? 'We could not compare these homes. Please try again.');
      })
      .catch(() => setError('We could not reach the server. Is the API running?'))
      .finally(() => setLoading(false));
  }, [parcelA, parcelB]);

  const choose = (key, option) => {
    const next = new URLSearchParams(searchParams);
    if (option) next.set(key, option.parcel_number); else next.delete(key);
    setSearchParams(next);
  };
  const swap = () => {
    const next = new URLSearchParams();
    if (parcelB) next.set('a', parcelB);
    if (parcelA) next.set('b', parcelA);
    setSearchParams(next);
  };

  const [a, b] = rows ?? [];
  const winners = rows ? ROWS.map(row => winner(row, a, b)) : [];
  const winsA = winners.filter(w => w === 'A').length;
  const winsB = winners.filter(w => w === 'B').length;
  const scored = ROWS.filter(row => row.better).length;

  const cell = (row, r, side, i) => (
    <TableCell className={winners[i] === side ? 'compare-better' : ''}>
      <div className='compare-value'>
        {row.show(r)}
        {winners[i] === side && <span className='status status-closed'>Better</span>}
      </div>
      {row.sub && row.sub(r) && <div className='compare-sub'>{row.sub(r)}</div>}
    </TableCell>
  );

  return (
    <main className='page theme-compare'>
      <div className='section-heading'>
        <Mural seed='compare' cols={4} rows={3} className='poster-mural' />
        <div>
          <p className='eyebrow'>Compare homes</p>
          <h2>Compare two properties</h2>
          <p className='query-description'>
            Pick two Philadelphia addresses to see their value, code-violation history, nearby crime and
            SEPTA access side by side. The better value in each row is highlighted.
          </p>
        </div>
      </div>

      <section className='query-panel'>
        <div className='search-panel compare-search'>
          <AddressSearch label='Home A' value={homeA} onChange={(option) => choose('a', option)} />
          <button type='button' className='button button-secondary' onClick={swap} disabled={!parcelA && !parcelB}
            aria-label='Swap home A and home B'>Swap</button>
          <AddressSearch label='Home B' value={homeB} onChange={(option) => choose('b', option)}
            placeholder='Start typing a second address, e.g. 5400 Lindbergh Blvd' />
        </div>

        <div className='result-area'>
          {loading && <p className='demo-note'><CircularProgress size={14} /> Comparing the two homes…</p>}
          {error && <p className='demo-note'>{error}</p>}
          {!loading && !error && !rows && (
            <p className='demo-note'>
              {parcelA || parcelB ? 'Now pick the second home.' : 'Pick two homes to start, e.g. 2612 E SOMERSET ST and 5400 Lindbergh Blvd.'}
            </p>
          )}

          {rows && !loading && (
            <>
              <div className='compare-summary'>
                <p>
                  <strong>{a.address_normalized}</strong> is better on {winsA} of {scored} measures,{' '}
                  <strong>{b.address_normalized}</strong> on {winsB}.
                  {' '}It is assessed at {formatCurrency(Math.abs(a.value_difference))}{' '}
                  {a.value_difference >= 0 ? 'more' : 'less'} than home B.
                </p>
              </div>
              <TableContainer className='data-table'>
                <Table size='small' className='compare-table'>
                  <TableHead>
                    <TableRow>
                      <TableCell />
                      {[a, b].map((r, i) => (
                        <TableCell key={r.side}>
                          <span className='eyebrow'>Home {r.side}</span>
                          <div className='compare-home'>
                            <Link to={`/properties/${encodeURIComponent(r.parcel_number)}`}>{r.address_normalized}</Link>
                          </div>
                          <div className='compare-sub'>Philadelphia, PA {r.zip_code} · {i === 0 ? winsA : winsB} better</div>
                        </TableCell>
                      ))}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {ROWS.map((row, i) => (
                      <TableRow key={row.label}>
                        <TableCell component='th' scope='row'>
                          <strong>{row.label}</strong>
                          {row.help && <div className='compare-sub'>{row.help}</div>}
                        </TableCell>
                        {cell(row, a, 'A', i)}
                        {cell(row, b, 'B', i)}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
              <p className='demo-note'>
                Value, year built and size are shown without a winner where it depends on what you need.
                Bedrooms and bathrooms are often not recorded in the city data.
              </p>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
