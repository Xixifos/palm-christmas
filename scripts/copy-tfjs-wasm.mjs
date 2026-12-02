import { chmodSync, cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// The page uses the TensorFlow.js hand-pose models only. Drop runtimes copied
// by older installs so they are not published with the site.
for (const stale of ['public/hands', 'public/models', 'public/wasm']) {
  rmSync(join(root, stale), { recursive: true, force: true });
}

const tfWasmSrc = join(root, 'node_modules/@tensorflow/tfjs-backend-wasm/dist');
const tfWasmDest = join(root, 'public/handpose/wasm');
mkdirSync(tfWasmDest, { recursive: true });
for (const name of ['tfjs-backend-wasm.wasm', 'tfjs-backend-wasm-simd.wasm']) {
  const dest = join(tfWasmDest, name);
  cpSync(join(tfWasmSrc, name), dest);
  chmodSync(dest, 0o644);
}

console.log('TensorFlow.js WASM 后端已就绪');
