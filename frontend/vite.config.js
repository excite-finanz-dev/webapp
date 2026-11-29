import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // Forward /api/... requests to the Python backend on port 8000.
    proxy: {
      '/api': 'http://localhost:8000',
    },
  },
});
