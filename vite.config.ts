import { defineConfig } from 'vite';

export default defineConfig({
  root: 'core',
  server: { port: 4173 },
  preview: { port: 4173 },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'es2022',
    minify: false,
    sourcemap: true,
  },
});
