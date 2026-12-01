import { defineConfig } from 'vite';
import { protocolStore } from './protocol-store';

export default defineConfig({
  root: 'core',
  plugins: [protocolStore()],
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
