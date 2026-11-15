import { NavLink } from 'react-router-dom';

function NavText({ href, text }) {
  return <NavLink to={href}>{text}</NavLink>;
}

export default function NavBar() {
  return (
    <header className='site-header'>
      <div className='site-wrap'>
        <NavLink className='brand' to='/'>Philly HomeCheck</NavLink>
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
