import { NavLink } from 'react-router-dom';

function NavText({ href, text }) {
  return <NavLink to={href}>{text}</NavLink>;
}

export default function NavBar() {
  return (
    <header className='site-header'>
      <div className='site-wrap'>
        <NavLink className='brand' to='/'>
          <span className='brand-mark' aria-hidden='true'>
            <svg width='18' height='18' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'>
              <path d='M3 11.5 12 4l9 7.5' />
              <path d='M5.5 10v9.5h13V10' />
              <path d='M10 19.5v-5h4v5' />
            </svg>
          </span>
          Philly HomeCheck
        </NavLink>
        <nav aria-label='Primary navigation'>
          <NavText href='/properties' text='Homes' />
          <NavText href='/safety' text='Safety' />
          <NavText href='/violations' text='Code violations' />
          <NavText href='/transit' text='Transit' />
          <NavText href='/compare' text='Compare' />
        </nav>
      </div>
    </header>
  );
}
