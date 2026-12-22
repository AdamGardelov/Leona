import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    // The backend sends this too; here it covers the pages Vite serves.
    headers: { 'X-Frame-Options': 'DENY' },
    proxy: { '/api': 'http://localhost:5080' },
  },
});
