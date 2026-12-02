import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    open: false,
  },
  base: '/',
  build: {
    target: ['es2020', 'safari14', 'chrome87'],
  },
});
