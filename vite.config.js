import { defineConfig } from 'vite';

// Relative base so the built game runs from any static server path (or a sub-folder).
export default defineConfig({
  base: './',
  server: { port: 5173, strictPort: false },
  preview: { port: 4173, strictPort: true },
  build: {
    target: 'es2022',
    sourcemap: false,
    assetsInlineLimit: 0,
    // three.js is one ~0.8 MB chunk; warn only for chunks that would really need lazy loading.
    chunkSizeWarningLimit: 5000
  }
});
