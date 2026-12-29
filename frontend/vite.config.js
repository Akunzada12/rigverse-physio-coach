import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:8000' } },
  build: { outDir: 'dist', chunkSizeWarningLimit: 1600 },
  test: { environment: 'node', include: ['tests/**/*.test.{js,jsx}'], testTimeout: 60000 },
});
