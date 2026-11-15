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

const ink = '#1a1a1a';
const paper = '#ffffff';
const brick = '#A33E33';
const line = '#c8c8c8';
const muted = '#4d4d4d';
const stripe = '#f4f4f4';
const sans = '"Public Sans", system-ui, -apple-system, "Segoe UI", sans-serif';
const serif = '"Source Serif 4", "Source Serif Pro", Georgia, "Times New Roman", serif';

export const theme = createTheme({
  palette: {
    primary: { main: brick, contrastText: '#ffffff' },
    secondary: { main: ink },
    background: { default: paper, paper },
    text: { primary: ink, secondary: muted },
    divider: line,
  },
  shape: { borderRadius: 0 },
  typography: {
    fontFamily: sans,
    fontFeatureSettings: '"tnum"',
    h1: { fontFamily: serif, fontWeight: 700, fontSize: '1.85rem', letterSpacing: 0, lineHeight: 1.2 },
    h2: { fontFamily: sans, fontWeight: 700, fontSize: '1.15rem', letterSpacing: 0, lineHeight: 1.3 },
    h3: { fontFamily: sans, fontWeight: 600, fontSize: '1rem', letterSpacing: 0 },
    button: { textTransform: 'none', fontWeight: 600, fontFamily: sans },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: { backgroundColor: paper, color: ink },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          backgroundColor: paper,
          borderRadius: 0,
          fontFamily: sans,
          '& .MuiOutlinedInput-notchedOutline': { borderColor: line },
          '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: ink },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: ink, borderWidth: 1 },
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: {
          fontFamily: sans,
          fontVariantNumeric: 'tabular-nums',
          borderColor: line,
          color: ink,
          padding: '8px 10px',
        },
        head: {
          fontSize: '0.82rem',
          fontWeight: 700,
          color: ink,
          backgroundColor: stripe,
        },
      },
    },
    MuiDataGrid: {
      styleOverrides: {
        root: {
          border: `1px solid ${line}`,
          borderRadius: 0,
          backgroundColor: paper,
          fontFamily: sans,
          fontVariantNumeric: 'tabular-nums',
          color: ink,
          '& .MuiDataGrid-columnHeaders': {
            backgroundColor: stripe,
            fontSize: '0.82rem',
            fontWeight: 700,
            color: ink,
          },
          '& .MuiDataGrid-cell': { borderColor: line },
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
