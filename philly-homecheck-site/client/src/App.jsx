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

// createTheme enables you to customize the look and feel of your app past the default
// here the colours and fonts match the Philly HomeCheck design (see styles.css)
export const theme = createTheme({
  palette: {
    primary: { main: '#355f4a' },
    secondary: { main: '#e7745f' },
    background: { default: '#f5f0e7', paper: '#ffffff' },
    text: { primary: '#17251f', secondary: '#637069' },
  },
  shape: { borderRadius: 0 },
  typography: {
    fontFamily: '"DM Sans", system-ui, sans-serif',
    button: { textTransform: 'none', fontWeight: 600 },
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
