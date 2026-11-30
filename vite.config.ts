import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig(({ mode }) => ({
  plugins: mode === 'https' ? [basicSsl()] : [],
  resolve: {
    alias: {
      // Only the tfjs runtime of hand-pose-detection is used; keep the legacy WASM out.
      '@mediapipe/hands': fileURLToPath(new URL('./src/mediapipe-hands-stub.ts', import.meta.url)),
    },
  },
  worker: {
    // The hand tracker dynamically imports its compute backend, so the worker
    // has to be an ES module. `new Worker(..., { type: 'module' })` matches.
    format: 'es',
  },
  server: {
    host: true,
    port: 47321,
    strictPort: true,
    allowedHosts: true,
  },
  preview: {
    host: true,
    port: 47321,
    strictPort: true,
    allowedHosts: true,
  },
}));
