import { BrowserRouter, Routes, Route } from "react-router-dom";
import { CssBaseline, ThemeProvider } from '@mui/material'
import { createTheme } from "@mui/material/styles";

import NavBar from './components/NavBar';
import DataCoverage from './components/DataCoverage';
import HomePage from './pages/HomePage';
import PropertiesPage from './pages/PropertiesPage';
import PropertyInfoPage from './pages/PropertyInfoPage';
import SafetyPage from './pages/SafetyPage';
import ViolationsPage from './pages/ViolationsPage';
import TransitPage from './pages/TransitPage';
import ComparePage from './pages/ComparePage';

const ink = '#16122b';
const paper = '#ffffff';
const page = '#16122b';
const cream = '#fff8ea';
const blue = '#3257ea';
const line = '#e6dcc6';
const muted = '#575270';
const sans = '"Public Sans", system-ui, -apple-system, "Segoe UI", sans-serif';
const display = '"Bricolage Grotesque", "Public Sans", system-ui, sans-serif';

// Small uppercase column headers shared by the MUI tables and the data grid.
// --theme-soft is the light tint of the topic color set by the .theme-* classes in styles.css.
const columnHeader = {
  fontSize: '0.72rem',
  fontWeight: 800,
  letterSpacing: '0.07em',
  textTransform: 'uppercase',
  color: ink,
  backgroundColor: 'var(--theme-soft)',
};

export const theme = createTheme({
  palette: {
    primary: { main: blue, contrastText: '#ffffff' },
    secondary: { main: ink },
    background: { default: page, paper },
    text: { primary: ink, secondary: muted },
    divider: line,
  },
  shape: { borderRadius: 8 },
  typography: {
    fontFamily: sans,
    fontFeatureSettings: '"tnum"',
    h1: { fontFamily: display, fontWeight: 800, fontSize: '1.85rem', letterSpacing: 0, lineHeight: 1.2 },
    h2: { fontFamily: display, fontWeight: 800, fontSize: '1.15rem', letterSpacing: 0, lineHeight: 1.3 },
    h3: { fontFamily: sans, fontWeight: 700, fontSize: '1rem', letterSpacing: 0 },
    button: { textTransform: 'none', fontWeight: 700, fontFamily: sans },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: { backgroundColor: page, color: ink },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          backgroundColor: paper,
          borderRadius: 16,
          fontFamily: sans,
          fontWeight: 600,
          '& .MuiOutlinedInput-notchedOutline': { borderColor: ink, borderWidth: 2, transition: 'box-shadow 0.1s ease' },
          '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: ink },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
            borderColor: ink,
            borderWidth: 2,
            boxShadow: '0 0 0 4px var(--theme)',
          },
        },
      },
    },
    MuiAutocomplete: {
      styleOverrides: {
        // 48px tall, the same height as the plain inputs and buttons (--control-h in styles.css)
        inputRoot: { paddingTop: 9, paddingBottom: 9 },
        paper: {
          marginTop: 6,
          border: `2px solid ${ink}`,
          borderRadius: 16,
          boxShadow: 'none',
        },
        listbox: { padding: 6 },
        option: {
          paddingTop: 8,
          paddingBottom: 8,
          borderRadius: 12,
          '&.Mui-focused': { backgroundColor: '#fff0bd !important' },
          '&[aria-selected="true"]': { backgroundColor: '#ffdcec !important' },
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: {
          fontFamily: sans,
          fontSize: '0.95rem',
          fontVariantNumeric: 'tabular-nums',
          borderColor: line,
          color: ink,
          padding: '11px 14px',
        },
        head: { ...columnHeader, borderBottom: `2px solid ${ink}` },
        footer: { borderBottom: 0 },
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: { '&.MuiTableRow-hover:hover': { backgroundColor: cream } },
      },
    },
    MuiDataGrid: {
      styleOverrides: {
        root: {
          border: 0,
          borderRadius: 18,
          backgroundColor: paper,
          fontFamily: sans,
          fontVariantNumeric: 'tabular-nums',
          color: ink,
          '& .MuiDataGrid-columnHeaders': { ...columnHeader, borderBottom: `2px solid ${ink}` },
          '& .MuiDataGrid-columnHeaderTitle': { fontWeight: 800 },
          '& .MuiDataGrid-columnSeparator': { display: 'none' },
          '& .MuiDataGrid-cell': { borderColor: line },
          '& .MuiDataGrid-cell:focus, & .MuiDataGrid-columnHeader:focus': { outline: 'none' },
          '& .MuiDataGrid-row:hover': { backgroundColor: cream },
          '& .MuiDataGrid-footerContainer': { borderColor: line },
          '& .MuiDataGrid-overlay': { backgroundColor: 'transparent' },
        },
      },
    },
  },
});

// App is the root component of our application and as children contain all our pages
// We use React Router's BrowserRouter and Routes components to define the pages for
// our application, with each Route component representing a page and the common
// NavBar component allowing us to navigate between pages (with hyperlinks).
// DataCoverage is a common footer telling users how current each dataset is.
// app-shell places the navigation rail beside the page (see styles.css)
export default function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <BrowserRouter>
        <div className="app-shell">
        <NavBar />
        <div className="app-main">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/properties" element={<PropertiesPage />} />
          <Route path="/properties/:parcel_number" element={<PropertyInfoPage />} />
          <Route path="/safety" element={<SafetyPage />} />
          <Route path="/violations" element={<ViolationsPage />} />
          <Route path="/transit" element={<TransitPage />} />
          <Route path="/compare" element={<ComparePage />} />
        </Routes>
        <DataCoverage />
        </div>
        </div>
      </BrowserRouter>
    </ThemeProvider>
  );
}
