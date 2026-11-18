import { defineConfig } from 'vite';

const base = process.env.PAGES_BASE_PATH ?? '/';
if (!base.startsWith('/') || !base.endsWith('/')) {
  throw new Error('PAGES_BASE_PATH must start and end with /');
}
export default defineConfig({
  base,
  build: { target: ['es2022', 'safari16'], sourcemap: false },
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
});
