import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import planApiPlugin from './vite-plugin-plan-api.js';

export default defineConfig({
  plugins: [react(), planApiPlugin()],
  css: {
    preprocessorOptions: {
      scss: { api: 'modern-compiler' },
    },
  },
  server: {
    port: 5173,
    open: true,
  },
  test: {
    environment: 'node',
    globals: true,
    setupFiles: './src/test/setup.js',
  },
});
