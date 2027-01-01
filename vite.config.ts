import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsInlineLimit: 8192,
    target: 'es2020',
    minify: 'esbuild',
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
});
