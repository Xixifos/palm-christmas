/**
 * Runs the same on-device lite hand model off the main thread.
 * The page sends a small ImageBitmap; landmarks come back. No frames are uploaded.
 */
import type { HostToWorker, WorkerToHost } from './handMessages.ts';
import { loadHandpose, type Tracker } from './handpose.ts';

const scope = globalThis as unknown as {
  postMessage(message: WorkerToHost): void;
  onmessage: ((event: MessageEvent<HostToWorker>) => void) | null;
};

let tracker: Tracker | null = null;
let canvas: OffscreenCanvas | null = null;
let ctx: OffscreenCanvasRenderingContext2D | null = null;

function post(message: WorkerToHost) {
  scope.postMessage(message);
}

async function load(backend: string | null) {
  try {
    tracker = await loadHandpose(
      (progress) => post({ type: 'progress', progress }),
      { backend },
    );
    canvas = new OffscreenCanvas(2, 2);
    ctx = canvas.getContext('2d', { willReadFrequently: tracker.backend !== 'webgl' });
    post({ type: 'ready', backend: tracker.backend, warmMs: tracker.warmMs });
  } catch (error) {
    post({
      type: 'error',
      message: error instanceof Error ? error.message : '手势模型没加载成功',
    });
  }
}

async function onFrame(id: number, bitmap: ImageBitmap, width: number, height: number) {
  try {
    if (!tracker || !canvas || !ctx) {
      post({ type: 'frame-error', id });
      return;
    }
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    const hands = await tracker.estimateCanvas(canvas);
    post({ type: 'hands', id, hands, inferMs: tracker.inferMs });
  } catch {
    post({ type: 'frame-error', id });
  } finally {
    bitmap.close();
  }
}

scope.onmessage = (event: MessageEvent<HostToWorker>) => {
  const msg = event.data;
  if (msg.type === 'load') {
    void load(msg.backend);
    return;
  }
  void onFrame(msg.id, msg.bitmap, msg.width, msg.height);
};
