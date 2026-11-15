import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // The original client uses port 3000; this one uses 3001 so both can run at the same time
    port: 3001,
    open: true,
  },
});
