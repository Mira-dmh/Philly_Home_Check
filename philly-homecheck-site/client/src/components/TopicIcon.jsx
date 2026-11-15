// Line icons for the five topics and the home button, drawn on a 24 x 24 grid
const PATHS = {
  home: ['M3 11.5 12 4l9 7.5', 'M5.5 10v9.5h13V10', 'M10 19.5v-5h4v5'],
  homes: ['M4 20V9l5-4 5 4v11', 'M14 20v-8h6v8', 'M2.5 20h19', 'M8 20v-4h2v4', 'M8 11h2'],
  safety: ['M12 3l7 3v5c0 4.6-2.9 8.3-7 10-4.1-1.7-7-5.4-7-10V6z', 'M9 12l2 2 4-4'],
  violations: ['M7 3h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M14 3v4h4', 'M12 11v4', 'M12 18h.01'],
  transit: ['M7 4h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M5 11h14', 'M8 17v2.5', 'M16 17v2.5', 'M8.5 14h.01', 'M15.5 14h.01'],
  compare: ['M4 20V8l4-3 4 3v12', 'M12 20v-9l4-3 4 3v9', 'M2.5 20h19'],
  search: ['M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14z', 'M20 20l-4-4'],
};

export default function TopicIcon({ name, size = 24 }) {
  return (
    <svg width={size} height={size} viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2'
      strokeLinecap='round' strokeLinejoin='round' aria-hidden='true' focusable='false'>
      {(PATHS[name] ?? []).map(d => <path key={d} d={d} />)}
    </svg>
  );
}
