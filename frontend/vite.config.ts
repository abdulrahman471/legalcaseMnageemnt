import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const API_TARGET = process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:4000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      // Consume the shared domain package from source (it is published as CommonJS for Node).
      '@lexflow/shared': path.resolve(__dirname, '../packages/shared/src/index.ts'),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    // Same-origin API in development: cookies stay first-party and CORS is not involved.
    proxy: { '/api': { target: API_TARGET, changeOrigin: false } },
  },
  preview: { port: 4173, proxy: { '/api': { target: API_TARGET } } },
  // 'hidden': maps are generated (for error-report symbolication) but not referenced from the bundle;
  // the web image deletes them so they are never served.
  build: { sourcemap: 'hidden', chunkSizeWarningLimit: 900 },
});
