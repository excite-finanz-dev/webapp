import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // Forward /api/... requests to the Python backend.
    // Default is the Docker service name. Outside Docker set BACKEND_URL=http://localhost:8000
    proxy: {
      '/api': process.env.BACKEND_URL ?? 'http://backend:8000',
    },
  },
});
