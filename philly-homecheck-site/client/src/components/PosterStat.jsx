import { DATA_COVERAGE } from './DataCoverage';

// Large figure on a topic page's poster: how many records the dataset holds and the dates it covers.
// `dataset` is the position in DATA_COVERAGE (0 properties, 1 violations, 2 crime, 3 transit).
export default function PosterStat({ dataset }) {
  const { detail, coverage } = DATA_COVERAGE[dataset];
  const [count, ...unit] = detail.split(' ');
  return (
    <p className='poster-stat'>
      <strong className='tabular'>{count}</strong>
      <span>{unit.join(' ')}<br />{coverage}</span>
    </p>
  );
}
