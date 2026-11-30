/**
 * On-device hand landmarks with TensorFlow.js (WASM first, then WebGL, then CPU).
 * Camera frames stay in the browser; only the static model files are downloaded.
 */
import * as tf from '@tensorflow/tfjs-core';
import {
  SupportedModels,
  createDetector,
  type HandDetector,
} from '@tensorflow-models/hand-pose-detection';
import { fitHandFrame } from './handLimit.ts';
import { INIT_STEPS } from './loadProgress.ts';

export type Landmark = { x: number; y: number; z: number };
export type DetectedHand = {
  landmarks: Landmark[];
  world?: Landmark[];
  handedness: 'Left' | 'Right';
  score: number;
};

export type LoadProgress =
  | { stage: 'download'; loaded: number; total: number }
  | { stage: 'init'; backend: string; step: string };

const BASE = `${import.meta.env.BASE_URL}handpose`;

// Uncompressed byte sizes, used as the progress denominator (gzip hides Content-Length).
const FILES: Array<{ path: string; size: number; optional?: boolean }> = [
  { path: 'detector/model.json', size: 108902 },
  { path: 'detector/group1-shard1of1.bin', size: 1919420 },
  { path: 'landmark/model.json', size: 81452 },
  { path: 'landmark/group1-shard1of1.bin', size: 2023432 },
  // Warms the HTTP cache for the WASM backend, which fetches this file itself.
  { path: 'wasm/tfjs-backend-wasm-simd.wasm', size: 424594, optional: true },
];
export const MODEL_BYTES = FILES.reduce((sum, file) => sum + file.size, 0);

const STALL_MS = 25000;

class StageError extends Error {}

function timeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer = 0;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = globalThis.setTimeout(() => reject(new StageError(message)), ms);
    }),
  ]).finally(() => globalThis.clearTimeout(timer));
}

function mb(bytes: number) {
  return (bytes / 1048576).toFixed(1);
}

/** Download every model file with byte-level progress and a stall watchdog. */
async function prefetch(onProgress: (p: LoadProgress) => void) {
  const loaded = new Map<string, number>();
  const report = () => {
    let sum = 0;
    for (const value of loaded.values()) sum += value;
    onProgress({ stage: 'download', loaded: Math.min(sum, MODEL_BYTES), total: MODEL_BYTES });
    return sum;
  };
  let lastTick = performance.now();
  let failed: Error | null = null;
  const controller = new AbortController();
  const watchdog = globalThis.setInterval(() => {
    if (performance.now() - lastTick > STALL_MS) {
      failed = new StageError(
        `下载太慢：${Math.round(STALL_MS / 1000)} 秒没收到数据（已下载 ${mb(report())}/${mb(MODEL_BYTES)} MB），请换个网络或稍后刷新`,
      );
      controller.abort();
    }
  }, 1000);

  try {
    const entries = await Promise.all(
      FILES.map(async (file) => {
        const url = `${BASE}/${file.path}`;
        if (file.optional) {
          try {
            return await fetchOne(file, url);
          } catch {
            loaded.set(file.path, file.size);
            report();
            return null;
          }
        }
        return fetchOne(file, url);
      }),
    );
    return new Map<string, ArrayBuffer>(entries.filter((entry) => entry !== null));
  } catch (error) {
    if (failed) throw failed;
    if (error instanceof StageError) throw error;
    throw new StageError('模型下载中断，请检查网络后刷新');
  } finally {
    globalThis.clearInterval(watchdog);
  }

  async function fetchOne(file: (typeof FILES)[number], url: string) {
    const response = await fetch(url, { signal: controller.signal, cache: 'default' });
    if (!response.ok) throw new StageError(`模型文件下载失败（${response.status}）：${file.path}`);
    const chunks: Uint8Array[] = [];
    let got = 0;
    if (response.body) {
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        got += value.byteLength;
        loaded.set(file.path, got);
        lastTick = performance.now();
        report();
      }
    } else {
      const buf = new Uint8Array(await response.arrayBuffer());
      chunks.push(buf);
      got = buf.byteLength;
      loaded.set(file.path, got);
      lastTick = performance.now();
      report();
    }
    const all = new Uint8Array(got);
    let offset = 0;
    for (const chunk of chunks) {
      all.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return [url, all.buffer] as const;
  }
}

function memoryHandler(files: Map<string, ArrayBuffer>, path: string) {
  const fetchFunc = async (input: RequestInfo | URL) => {
    const key = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const hit = [...files.entries()].find(([url]) => key === url || key.endsWith(url));
    if (!hit) throw new Error(`缺少模型文件 ${key}`);
    return new Response(hit[1].slice(0), { status: 200 });
  };
  const handler = tf.io.http(`${BASE}/${path}`, { fetchFunc });
  // hand-pose-detection calls url.indexOf('https://tfhub.dev') before loadGraphModel,
  // which itself accepts an IOHandler. Give the handler that one string method.
  return Object.assign(handler, { indexOf: () => -1 });
}

function makeCanvas(width: number, height: number) {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  return new OffscreenCanvas(width, height);
}

type Drawable = HTMLCanvasElement | OffscreenCanvas;

function canvas2d(canvas: Drawable, willReadFrequently: boolean) {
  return canvas.getContext('2d', { willReadFrequently }) as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;
}

async function useBackend(name: 'webgl' | 'wasm' | 'cpu') {
  if (name === 'wasm') {
    const inWorker = typeof document === 'undefined';
    // Module workers have no importScripts. tfjs-backend-wasm treats that as Node
    // and tries to read the .wasm file from disk. A stub selects the browser loader;
    // the binary itself is fetched by URL below.
    const scope = globalThis as { importScripts?: () => void };
    if (inWorker && typeof scope.importScripts !== 'function') {
      scope.importScripts = () => {
        throw new Error('importScripts is not available in this worker');
      };
    }
    const wasm = await import('@tensorflow/tfjs-backend-wasm');
    wasm.setWasmPaths(
      {
        'tfjs-backend-wasm.wasm': `${BASE}/wasm/tfjs-backend-wasm.wasm`,
        'tfjs-backend-wasm-simd.wasm': `${BASE}/wasm/tfjs-backend-wasm-simd.wasm`,
        'tfjs-backend-wasm-threaded-simd.wasm': `${BASE}/wasm/tfjs-backend-wasm-simd.wasm`,
      },
      // In a worker, fetch the binary. The page keeps the loader that already works.
      inWorker,
    );
  }
  if (name === 'webgl') await import('@tensorflow/tfjs-backend-webgl');
  if (name === 'cpu') await import('@tensorflow/tfjs-backend-cpu');
  const ok = await tf.setBackend(name);
  if (!ok) throw new StageError(`${name} 后端不可用`);
  await tf.ready();
}

export async function loadHandpose(
  onProgress: (p: LoadProgress) => void,
  options?: { backend?: string | null },
) {
  const files = await prefetch(onProgress);
  const errors: string[] = [];
  const warmCanvas = makeCanvas(256, 256);
  canvas2d(warmCanvas, true)?.fillRect(0, 0, 256, 256);

  // WASM (SIMD) first: tiny, no shader compilation, and it leaves the GPU to the
  // three.js scene. WebGL is the fallback for browsers without WebAssembly.
  // A worker must be told the page's ?backend= flag; its own location is the script URL.
  const forced =
    options !== undefined
      ? options.backend ?? null
      : new URLSearchParams(globalThis.location?.search ?? '').get('backend');
  const order = (['wasm', 'webgl', 'cpu'] as const).filter((name) => !forced || forced === name);
  for (const backend of order) {
    let detector: HandDetector | null = null;
    try {
      onProgress({ stage: 'init', backend, step: INIT_STEPS.backend });
      await timeout(useBackend(backend), 45000, `${backend} 后端启动超时`);
      onProgress({ stage: 'init', backend, step: INIT_STEPS.model });
      detector = await timeout(
        createDetector(SupportedModels.MediaPipeHands, {
          runtime: 'tfjs',
          modelType: 'lite',
          maxHands: 1,
          detectorModelUrl: memoryHandler(files, 'detector/model.json') as unknown as string,
          landmarkModelUrl: memoryHandler(files, 'landmark/model.json') as unknown as string,
        }),
        30000,
        `${backend} 载入模型超时`,
      );
      onProgress({ stage: 'init', backend, step: INIT_STEPS.warm });
      const started = performance.now();
      await timeout(
        detector.estimateHands(warmCanvas as HTMLCanvasElement, { staticImageMode: true }),
        45000,
        `${backend} 预热超时`,
      );
      const warmMs = performance.now() - started;
      return makeTracker(detector, backend, warmMs);
    } catch (error) {
      detector?.dispose();
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }
  throw new StageError(`设备上的识别引擎都没启动成功（${errors.join('；')}）`);
}

function makeTracker(detector: HandDetector, backend: string, warmMs: number) {
  let inferMs = 0;
  // Copy into a small canvas when the source is larger than the model needs.
  // A frame that is already that size is passed through so we don't copy twice.
  const frame = makeCanvas(2, 2);
  const ctx = canvas2d(frame, backend !== 'webgl');

  async function detect(source: CanvasImageSource, srcW: number, srcH: number): Promise<DetectedHand[]> {
    if (!srcW || !srcH) return [];
    const { width: w, height: h } = fitHandFrame(srcW, srcH);
    let input: CanvasImageSource = source;
    if (w !== srcW || h !== srcH) {
      if (!ctx) return [];
      if (frame.width !== w || frame.height !== h) {
        frame.width = w;
        frame.height = h;
      }
      ctx.drawImage(source, 0, 0, w, h);
      input = frame;
    }
    const started = performance.now();
    const hands = await detector.estimateHands(input as HTMLCanvasElement, {
      flipHorizontal: false,
      staticImageMode: false,
    });
    inferMs = inferMs ? inferMs * 0.8 + (performance.now() - started) * 0.2 : performance.now() - started;
    return hands.map((hand) => ({
      landmarks: hand.keypoints.map((p) => ({ x: p.x / w, y: p.y / h, z: p.z ?? 0 })),
      world: hand.keypoints3D?.map((p) => ({ x: p.x, y: p.y, z: p.z ?? 0 })),
      handedness: hand.handedness,
      score: hand.score,
    }));
  }

  return {
    backend,
    warmMs,
    get inferMs() {
      return inferMs;
    },
    estimate(video: HTMLVideoElement) {
      return detect(video, video.videoWidth, video.videoHeight);
    },
    estimateCanvas(canvas: Drawable) {
      return detect(canvas, canvas.width, canvas.height);
    },
  };
}

export type Tracker = ReturnType<typeof makeTracker>;
