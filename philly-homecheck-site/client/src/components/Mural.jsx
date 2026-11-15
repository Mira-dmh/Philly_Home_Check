// Decorative tile mural (Philadelphia is known for its murals and rowhouse blocks).
// Draws a grid of flat geometric tiles; the pattern is random but fixed by `seed`,
// so a page always shows the same mural. Colors are the CSS variables from styles.css.
const COLORS = ['red', 'blue', 'yellow', 'green', 'purple', 'orange', 'pink', 'sky', 'lime'];
const SIZE = 100;

// Small seeded random number generator (mulberry32), seeded from a string
function makeRandom(seed) {
  let h = 1779033703;
  for (let i = 0; i < seed.length; i += 1) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const fill = (name) => `var(--${name})`;

// Each shape is drawn on a 100 x 100 tile: b = second color, c = third color
const SHAPES = [
  // quarter circle
  (b) => <path d='M0 0H100A100 100 0 0 1 0 100Z' fill={fill(b)} />,
  // half circle
  (b) => <path d='M0 50A50 50 0 0 1 100 50Z' fill={fill(b)} />,
  // dot inside a circle
  (b, c) => <><circle cx='50' cy='50' r='36' fill={fill(b)} /><circle cx='50' cy='50' r='13' fill={fill(c)} /></>,
  // triangle
  (b) => <path d='M0 100L100 0V100Z' fill={fill(b)} />,
  // stripes
  (b) => <><rect x='20' width='20' height='100' fill={fill(b)} /><rect x='60' width='20' height='100' fill={fill(b)} /></>,
  // four dots
  (b) => <>{[27, 73].map(x => [27, 73].map(y => <circle key={`${x}${y}`} cx={x} cy={y} r='14' fill={fill(b)} />))}</>,
  // leaf (two quarter circles)
  (b) => <path d='M0 100A100 100 0 0 1 100 0A100 100 0 0 1 0 100Z' fill={fill(b)} />,
  // rowhouse with a cornice, two windows and a door
  (b, c) => (
    <>
      <rect x='16' y='34' width='68' height='66' fill={fill(b)} />
      <rect x='10' y='24' width='80' height='12' fill={fill(c)} />
      <rect x='26' y='46' width='16' height='18' fill='var(--ink)' />
      <rect x='58' y='46' width='16' height='18' fill='var(--ink)' />
      <rect x='42' y='74' width='16' height='26' fill={fill(c)} />
    </>
  ),
  // arched window
  (b, c) => <><path d='M20 100V50A30 30 0 0 1 80 50V100Z' fill={fill(b)} /><path d='M36 100V54A14 14 0 0 1 64 54V100Z' fill={fill(c)} /></>,
  // transit line with a station
  (b, c) => <><rect y='40' width='100' height='20' fill={fill(b)} /><circle cx='50' cy='50' r='19' fill='var(--ink)' /><circle cx='50' cy='50' r='11' fill={fill(c)} /></>,
  // checker
  (b) => <><rect width='50' height='50' fill={fill(b)} /><rect x='50' y='50' width='50' height='50' fill={fill(b)} /></>,
];
// Shapes that should stay upright
const UPRIGHT = new Set([7, 8]);

export default function Mural({ seed = 'philly', cols = 6, rows = 3, className = '', fit = 'slice', align = 'xMidYMid' }) {
  const random = makeRandom(seed);
  const pick = (exclude) => {
    const options = COLORS.filter(c => !exclude.includes(c));
    return options[Math.floor(random() * options.length)];
  };
  const grid = [];
  const tiles = [];
  for (let r = 0; r < rows; r += 1) {
    grid.push([]);
    for (let c = 0; c < cols; c += 1) {
      // background differs from the tiles to the left and above
      const bg = pick([grid[r][c - 1], grid[r - 1]?.[c]].filter(Boolean));
      grid[r].push(bg);
      const second = pick([bg]);
      const third = pick([bg, second]);
      const shape = Math.floor(random() * SHAPES.length);
      const turn = UPRIGHT.has(shape) ? 0 : Math.floor(random() * 4) * 90;
      tiles.push(
        <g key={`${r}-${c}`} className='mural-tile' transform={`translate(${c * SIZE} ${r * SIZE})`}>
          <rect width={SIZE} height={SIZE} fill={fill(bg)} />
          <g transform={`rotate(${turn} 50 50)`}>
            {/* styles.css turns this group when the pointer is over the tile */}
            <g className={UPRIGHT.has(shape) ? 'mural-shape upright' : 'mural-shape'}>{SHAPES[shape](second, third)}</g>
          </g>
        </g>
      );
    }
  }
  return (
    <svg className={`mural ${className}`} viewBox={`0 0 ${cols * SIZE} ${rows * SIZE}`}
      preserveAspectRatio={`${align} ${fit}`} aria-hidden='true' focusable='false'>
      {tiles}
    </svg>
  );
}
