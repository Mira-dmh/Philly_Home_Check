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

const ink = '#17171c';
const paper = '#ffffff';
const page = '#fbf8f1';
const blue = '#2456c9';
const line = '#e4dfd3';
const muted = '#57565c';
const sans = '"Public Sans", system-ui, -apple-system, "Segoe UI", sans-serif';
const display = '"Archivo", "Public Sans", system-ui, sans-serif';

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
          borderRadius: 8,
          fontFamily: sans,
          fontWeight: 500,
          '& .MuiOutlinedInput-notchedOutline': { borderColor: ink, borderWidth: 2, transition: 'box-shadow 0.1s ease' },
          '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: ink },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
            borderColor: ink,
            borderWidth: 2,
            boxShadow: '3px 3px 0 var(--theme)',
          },
        },
      },
    },
    MuiAutocomplete: {
      styleOverrides: {
        // 48px tall, the same height as the plain inputs and buttons (--control-h in styles.css)
        inputRoot: { paddingTop: 5, paddingBottom: 5 },
        paper: {
          marginTop: 6,
          border: `2px solid ${ink}`,
          borderRadius: 8,
          boxShadow: `5px 5px 0 ${ink}`,
        },
        option: { paddingTop: 8, paddingBottom: 8 },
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
        root: { '&.MuiTableRow-hover:hover': { backgroundColor: page } },
      },
    },
    MuiDataGrid: {
      styleOverrides: {
        root: {
          border: `2px solid ${ink}`,
          borderRadius: 8,
          backgroundColor: paper,
          fontFamily: sans,
          fontVariantNumeric: 'tabular-nums',
          color: ink,
          '& .MuiDataGrid-columnHeaders': { ...columnHeader, borderBottom: `2px solid ${ink}` },
          '& .MuiDataGrid-columnHeaderTitle': { fontWeight: 800 },
          '& .MuiDataGrid-columnSeparator': { display: 'none' },
          '& .MuiDataGrid-cell': { borderColor: line },
          '& .MuiDataGrid-cell:focus, & .MuiDataGrid-columnHeader:focus': { outline: 'none' },
          '& .MuiDataGrid-row:hover': { backgroundColor: page },
          '& .MuiDataGrid-footerContainer': { borderColor: line },
        },
      },
    },
  },
});

// App is the root component of our application and as children contain all our pages
// We use React Router's BrowserRouter and Routes components to define the pages for
// our application, with each Route component representing a page and the common
// NavBar component allowing us to navigate between pages (with hyperlinks).
// DataCoverage is a common footer telling users how current each dataset is
export default function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <BrowserRouter>
        <NavBar />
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
      </BrowserRouter>
    </ThemeProvider>
  );
}
