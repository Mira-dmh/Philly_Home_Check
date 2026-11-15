import { NavLink } from 'react-router-dom';
import TopicIcon from './TopicIcon';

const LINKS = [
  { to: '/properties', topic: 'homes', label: 'Homes' },
  { to: '/safety', topic: 'safety', label: 'Safety' },
  { to: '/violations', topic: 'violations', label: 'Violations' },
  { to: '/transit', topic: 'transit', label: 'Transit' },
  { to: '/compare', topic: 'compare', label: 'Compare' },
];

// Navigation rail: a column of color tiles on the left of the window (a row along the bottom on phones).
// Each topic keeps its tile color on every page.
export default function NavBar() {
  return (
    <header className='rail'>
      <NavLink className='rail-brand' to='/' end aria-label='Philly HomeCheck home'>
        <span className='rail-brand-mark'><TopicIcon name='home' size={26} /></span>
        <span className='rail-brand-name'>Philly<br />HomeCheck</span>
      </NavLink>
      <nav className='rail-links' aria-label='Primary navigation'>
        <NavLink className='rail-link rail-home' to='/' end>
          <span className='rail-icon'><TopicIcon name='search' /></span>
          <span className='rail-label'>Search</span>
        </NavLink>
        {LINKS.map(l => (
          <NavLink key={l.to} className={`rail-link theme-${l.topic}`} to={l.to}>
            <span className='rail-icon'><TopicIcon name={l.topic} /></span>
            <span className='rail-label'>{l.label}</span>
          </NavLink>
        ))}
      </nav>
    </header>
  );
}
