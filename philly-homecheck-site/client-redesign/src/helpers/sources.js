// Real public dataset pages used as source links in the UI.
export const SOURCES = {
  properties: {
    label: 'OpenDataPhilly — Philadelphia Properties and Assessment History',
    href: 'https://opendataphilly.org/datasets/philadelphia-properties-and-assessment-history/',
  },
  violations: {
    label: 'OpenDataPhilly — Licenses and Inspections Code Violations',
    href: 'https://opendataphilly.org/datasets/licenses-and-inspections-code-violations/',
  },
  crime: {
    label: 'OpenDataPhilly — Crime Incidents',
    href: 'https://opendataphilly.org/datasets/crime-incidents/',
  },
  septa: {
    label: 'OpenDataPhilly — SEPTA GTFS',
    href: 'https://opendataphilly.org/datasets/septa-gtfs/',
  },
};

// Transit data coverage, from the google_bus.zip / google_rail.zip calendars loaded for this project.
export const SEPTA_COVERAGE = 'SEPTA GTFS schedule, effective Sep 27, 2026 (snapshot)';
export const SEPTA_COVERAGE_DETAIL = 'Bus feed valid Sep 27, 2026 – Feb 20, 2027; Regional Rail feed valid Sep 27 – Nov 21, 2026.';
