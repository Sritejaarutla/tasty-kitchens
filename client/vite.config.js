import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const api = 'http://127.0.0.1:4100';
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    proxy: { '/api': api, '/media': api, '/socket.io': { target: api, ws: true } },
  },
});
