import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In Docker the API is reachable as "api"; locally it is localhost.
const apiTarget = process.env.API_URL || 'http://localhost:4000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': apiTarget },
  },
});
