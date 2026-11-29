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
