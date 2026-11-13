import { NavLink } from 'react-router-dom';

// The hyperlinks in the NavBar contain a lot of repeated code so a
// helper component NavText local to the file is defined to prevent repeated code.
function NavText({ href, text }) {
  return <NavLink to={href}>{text}</NavLink>;
}

// Here, we define the NavBar, styled like the header of the Philly HomeCheck design (styles.css)
export default function NavBar() {
  return (
    <header className='site-header'>
      <NavLink className='brand' to='/' aria-label='Philly HomeCheck home'>
        <span className='brand-mark' aria-hidden='true'>PH</span>
        <span>Philly HomeCheck</span>
      </NavLink>
      <nav aria-label='Primary navigation'>
        <NavText href='/properties' text='Properties' />
        <NavText href='/safety' text='Safety' />
        <NavText href='/violations' text='Violations' />
        <NavText href='/transit' text='Transit' />
      </nav>
      <NavLink className='header-link' to='/properties'>Search the city <span aria-hidden='true'>↗</span></NavLink>
    </header>
  );
}
