import config from '../config.json';

// Base URL of the API server. A deployed build sets VITE_API_URL when it is built
// (e.g. https://philly-homecheck-api.onrender.com); local development uses config.json.
export const API_URL = (import.meta.env.VITE_API_URL || `http://${config.server_host}:${config.server_port}`).replace(/\/+$/, '');
