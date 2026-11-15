import Mural from './Mural';
import { SOURCES, SEPTA_COVERAGE, SEPTA_COVERAGE_DETAIL } from '../helpers/sources';

// Footer shown on every page (rendered in App.jsx under the routes) telling users how current the data is.
// The dates were measured from the database tables (min / max of the date columns), see README "Data coverage".
export const DATA_COVERAGE = [
  { name: 'Property records', source: 'Philadelphia OPA Properties and Assessment History', coverage: 'Current assessment snapshot', detail: '583,717 parcels', href: SOURCES.properties.href },
  { name: 'Code violations', source: 'L&I Code Violations', coverage: 'Jan 1, 2019 – Oct 17, 2026', detail: '730,887 violations', href: SOURCES.violations.href },
  { name: 'Crime incidents', source: 'Philadelphia Police crime incidents', coverage: 'Jan 1 – Oct 16, 2026', detail: '120,733 incidents', href: SOURCES.crime.href },
  { name: 'Transit', source: 'SEPTA public GTFS feed', coverage: SEPTA_COVERAGE, detail: '14,238 stops · 178 routes', href: SOURCES.septa.href },
];

export default function DataCoverage() {
  return (
    <footer className='data-coverage' aria-label='Data sources'>
      <Mural seed='footer' cols={16} rows={1} className='footer-mural' />
      <div className='site-wrap'>
      <h2>Data sources</h2>
      <table className='plain-table coverage-table'>
        <thead>
          <tr>
            <th scope='col'>Dataset</th>
            <th scope='col'>Coverage</th>
            <th scope='col'>Records</th>
            <th scope='col'>Source</th>
          </tr>
        </thead>
        <tbody>
          {DATA_COVERAGE.map(d => (
            <tr key={d.name}>
              <th scope='row'>{d.name}</th>
              <td title={d.name === 'Transit' ? SEPTA_COVERAGE_DETAIL : undefined}>{d.coverage}</td>
              <td className='tabular'>{d.detail}</td>
              <td><a href={d.href} target='_blank' rel='noopener noreferrer'>{d.source}</a></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className='coverage-note'>Public City of Philadelphia and SEPTA open data, loaded in November 2026. Records may be incomplete or out of date. Confirm with the city before making decisions.</p>
      <p className='coverage-note'>{SEPTA_COVERAGE_DETAIL}</p>
      </div>
    </footer>
  );
}
