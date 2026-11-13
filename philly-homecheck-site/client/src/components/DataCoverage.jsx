// Footer shown on every page (rendered in App.jsx under the routes) telling users how current the data is.
// The dates were measured from the database tables (min / max of the date columns), see README "Data coverage".
export const DATA_COVERAGE = [
  { name: 'Property records', source: 'Philadelphia OPA Properties & Assessment History', coverage: 'Current assessment snapshot · 583,717 parcels' },
  { name: 'Code violations', source: 'L&I Code Violations, 2019 to present', coverage: 'Jan 1, 2019 – Oct 17, 2026 · 730,887 violations' },
  { name: 'Crime incidents', source: 'Philadelphia Police crime incidents', coverage: 'Jan 1 – Oct 16, 2026 · 120,733 incidents' },
  { name: 'Transit', source: 'SEPTA public GTFS feed', coverage: '14,238 stops · 178 bus, trolley, subway and rail routes' },
];

export default function DataCoverage() {
  return (
    <footer className='data-coverage' aria-label='Data coverage'>
      <p className='eyebrow'>About the data</p>
      <div className='coverage-grid'>
        {DATA_COVERAGE.map(d => (
          <div key={d.name}>
            <strong>{d.name}</strong>
            <span>{d.coverage}</span>
            <small>{d.source}</small>
          </div>
        ))}
      </div>
      <p className='coverage-note'>Public City of Philadelphia and SEPTA open data, loaded in November 2026. Records may be incomplete or out of date; always confirm with the city before making decisions.</p>
    </footer>
  );
}
