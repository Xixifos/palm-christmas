import { cpSync, createWriteStream, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const wasmSrc = join(root, 'node_modules/@mediapipe/tasks-vision/wasm');
const wasmDest = join(root, 'public/wasm');
mkdirSync(wasmDest, { recursive: true });
cpSync(wasmSrc, wasmDest, { recursive: true });

const modelDest = join(root, 'public/models/hand_landmarker.task');
if (!existsSync(modelDest)) {
  mkdirSync(dirname(modelDest), { recursive: true });
  const url =
    'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
  const response = await fetch(url);
  if (!response.ok || !response.body) {
    throw new Error(`手势模型下载失败（${response.status}）。请检查网络后重新 npm install。`);
  }
  await pipeline(Readable.fromWeb(response.body), createWriteStream(modelDest));
}

console.log('MediaPipe wasm 与手势模型已就绪');


const handsSrc = join(root, 'node_modules/@mediapipe/hands');
const handsDest = join(root, 'public/hands');
mkdirSync(handsDest, { recursive: true });
for (const name of readdirSync(handsSrc)) {
  if (name === 'package.json' || name.endsWith('.md') || name.endsWith('.d.ts')) continue;
  cpSync(join(handsSrc, name), join(handsDest, name));
}

console.log('MediaPipe Hands 资源已就绪');

// TensorFlow.js WASM backend binaries for the on-device hand tracker (src/handpose.ts).
const tfWasmSrc = join(root, 'node_modules/@tensorflow/tfjs-backend-wasm/dist');
const tfWasmDest = join(root, 'public/handpose/wasm');
mkdirSync(tfWasmDest, { recursive: true });
for (const name of ['tfjs-backend-wasm.wasm', 'tfjs-backend-wasm-simd.wasm']) {
  cpSync(join(tfWasmSrc, name), join(tfWasmDest, name));
}

console.log('TensorFlow.js WASM 后端已就绪');
