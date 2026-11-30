import { GestureEngine, type GestureSnapshot } from './gestures/engine.ts';
import type { HandInput } from './gestures/types.ts';
import { fitHandFrame } from './handLimit.ts';
import type { HostToWorker, WireHand, WorkerToHost } from './handMessages.ts';
import type { LoadProgress, Tracker } from './handpose.ts';
import {
  advanceLoadRatio,
  downloadWelcome,
  stageRatio,
  type RecognitionPhase,
} from './loadProgress.ts';
import { createInferCadence } from './scene/quality.ts';

const debug = new URLSearchParams(location.search).has('debug');
const empty: GestureSnapshot = { pose: null, present: false, scores: {} };

export type HandsInfo = {
  ready: boolean;
  /** loading until warmup finishes, ready after that, error if startup failed. */
  phase: RecognitionPhase;
  /** 0–1. Reaches 1 only after the detector has warmed up. */
  progressRatio: number;
  /** Welcome-sheet copy. The overall percent lives on the bar, not in this string. */
  welcome: string;
  backend: string | null;
  warmMs: number;
  inferMs: number;
  progress: string;
  /** True when landmarks are computed off the main thread. */
  worker: boolean;
  /** Minimum wait before the next inference. 0 while frames are cheap. */
  intervalMs: number;
};

function explain(error: unknown): Error {
  if (error instanceof DOMException && error.name === 'NotAllowedError') {
    return new Error('摄像头权限被拒绝了。请在浏览器地址栏允许镜头后再试。');
  }
  if (error instanceof DOMException && error.name === 'NotFoundError') {
    return new Error('没有找到可用的摄像头。');
  }
  if (error instanceof Error && error.message) return error;
  return new Error('打不开摄像头');
}

const BACKEND_LABEL: Record<string, string> = { webgl: 'GPU', wasm: 'WASM', cpu: 'CPU' };

function describe(progress: LoadProgress) {
  if (progress.stage === 'download') {
    const pct = Math.floor((progress.loaded / progress.total) * 100);
    const done = (progress.loaded / 1048576).toFixed(1);
    const all = (progress.total / 1048576).toFixed(1);
    return `正在下载手势模型 ${pct}%（${done}/${all} MB）`;
  }
  return `手势模型已下载，正在初始化（${BACKEND_LABEL[progress.backend] ?? progress.backend}·${progress.step}）…`;
}

export function createHands() {
  const engine = new GestureEngine();
  const cadence = createInferCadence();
  let tracker: Tracker | null = null;
  let worker: Worker | null = null;
  let usingWorker = false;
  let loading: Promise<void> | null = null;
  let mainLoading: Promise<void> | null = null;
  let video: HTMLVideoElement | null = null;
  let running = false;
  let busy = false;
  let last = empty;
  let progressText = '正在准备手势识别…';
  let welcomeText = '正在准备手势识别…';
  let progressRatio = 0;
  let phase: RecognitionPhase = 'loading';
  let backendName: string | null = null;
  let warmMs = 0;
  let inferMs = 0;
  let frameId = 0;
  let frameTimer = 0;
  let failures = 0;
  let pendingAspect = 1;
  let lastSent = 0;
  const listeners = new Set<(text: string, ratio: number) => void>();
  const scratch = document.createElement('canvas');
  const scratchCtx = scratch.getContext('2d', { willReadFrequently: false });

  function notify() {
    for (const listener of listeners) listener(progressText, progressRatio);
  }

  function emit(text: string, ratio?: number, welcome?: string) {
    progressText = text;
    if (welcome !== undefined) welcomeText = welcome;
    if (ratio !== undefined && phase !== 'ready') {
      progressRatio = advanceLoadRatio(progressRatio, ratio);
    }
    notify();
  }

  function emitReady() {
    phase = 'ready';
    progressText = '手势识别已就绪';
    welcomeText = '手势识别已就绪';
    progressRatio = advanceLoadRatio(progressRatio, 1, true);
    notify();
  }

  function publish(progress: LoadProgress) {
    const welcome = progress.stage === 'download'
      ? downloadWelcome(progress.loaded, progress.total)
      : describe(progress);
    emit(describe(progress), stageRatio(progress), welcome);
  }

  function onProgress(listener: (text: string, ratio: number) => void) {
    listeners.add(listener);
    listener(progressText, progressRatio);
    return () => listeners.delete(listener);
  }

  function noteBackend(name: string) {
    backendName = name;
    // The WebGL runtime builds its own context and stalls the scene context if
    // they take turns every frame. WASM and CPU do not.
    cadence.setFloor(name === 'webgl' ? 48 : 0);
  }

  function applyHands(found: WireHand[], aspect: number) {
    const hands: HandInput[] = found.map((hand) => ({
      landmarks: hand.landmarks,
      world: hand.world,
      handedness: hand.handedness,
      aspect,
    }));
    last = engine.update(hands, performance.now());
    if (debug) (window as unknown as { __palmHands?: HandInput[] }).__palmHands = hands;
  }

  function stopWorker() {
    window.clearTimeout(frameTimer);
    worker?.terminate();
    worker = null;
    usingWorker = false;
    busy = false;
  }

  async function loadMain() {
    if (tracker) return;
    if (mainLoading) return mainLoading;
    mainLoading = (async () => {
      const mod = await import('./handpose.ts');
      tracker = await mod.loadHandpose((progress) => publish(progress));
      noteBackend(tracker.backend);
      warmMs = tracker.warmMs;
    })().catch((error: unknown) => {
      mainLoading = null;
      throw error;
    });
    return mainLoading;
  }

  function openWorker(backend: string | null) {
    return new Promise<void>((resolve, reject) => {
      const next = new Worker(new URL('./handWorker.ts', import.meta.url), { type: 'module' });
      worker = next;
      let settled = false;
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error('手势线程启动超时'));
      }, 90000);
      next.onerror = () => {
        if (settled) {
          // The model was ready and the thread then died. Move inference back
          // onto the page so gestures keep working.
          void fallbackToMain();
          return;
        }
        settled = true;
        window.clearTimeout(timer);
        reject(new Error('手势线程启动失败'));
      };
      next.onmessage = (event: MessageEvent<WorkerToHost>) => {
        if (worker !== next) return;
        const msg = event.data;
        if (msg.type === 'progress') {
          publish(msg.progress);
          return;
        }
        if (msg.type === 'ready') {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          usingWorker = true;
          noteBackend(msg.backend);
          warmMs = msg.warmMs;
          resolve();
          return;
        }
        if (msg.type === 'error') {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          reject(new Error(msg.message));
          return;
        }
        if (msg.id !== frameId) return;
        window.clearTimeout(frameTimer);
        busy = false;
        if (msg.type === 'hands') {
          failures = 0;
          inferMs = msg.inferMs;
          applyHands(msg.hands, pendingAspect);
          return;
        }
        noteFrameFailure();
      };
      const hello: HostToWorker = { type: 'load', backend };
      next.postMessage(hello);
    });
  }

  async function fallbackToMain() {
    if (tracker) {
      stopWorker();
      return;
    }
    stopWorker();
    try {
      await loadMain();
    } catch {
      // The original load() error path already covers a failed startup.
    }
  }

  function noteFrameFailure() {
    failures += 1;
    if (failures >= 3 && usingWorker) void fallbackToMain();
  }

  async function load() {
    if (tracker || usingWorker) return;
    if (loading) return loading;
    phase = 'loading';
    progressRatio = 0;
    loading = (async () => {
      const scriptRatio = stageRatio({ stage: 'script' });
      emit('正在下载识别程序…', scriptRatio, '正在下载识别程序…');
      const backend = new URLSearchParams(location.search).get('backend');
      if (typeof Worker !== 'undefined' && typeof createImageBitmap === 'function') {
        try {
          await openWorker(backend);
          emitReady();
          return;
        } catch {
          stopWorker();
        }
      }
      await loadMain();
      emitReady();
    })().catch((error: unknown) => {
      loading = null;
      phase = 'error';
      const message =
        error instanceof Error && error.message
          ? `手势模型没加载成功：${error.message}`
          : '手势模型没加载成功，请刷新后再试。';
      emit(message, undefined, message);
      throw new Error(message);
    });
    return loading;
  }

  async function start(element: HTMLVideoElement, hooks?: { onCameraReady?: () => void }) {
    if (!window.isSecureContext) {
      throw new Error('当前不是安全地址，浏览器拒绝打开摄像头。请用 https 地址打开这一页。');
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('这个浏览器打不开摄像头。');
    }

    // Request the camera in this user-gesture turn, before waiting on the model.
    const stream = await requestCamera();
    element.setAttribute('playsinline', 'true');
    element.setAttribute('webkit-playsinline', 'true');
    element.muted = true;
    element.defaultMuted = true;
    element.setAttribute('muted', '');
    element.autoplay = true;
    element.srcObject = stream;
    try {
      if (element.readyState < 2) {
        await new Promise<void>((resolve, reject) => {
          const ok = () => resolve();
          const fail = () => reject(new Error('摄像头画面没有出来。'));
          element.addEventListener('loadedmetadata', ok, { once: true });
          element.addEventListener('error', fail, { once: true });
        });
      }
      await element.play();
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop());
      element.srcObject = null;
      throw explain(error);
    }
    video = element;
    running = true;
    hooks?.onCameraReady?.();
    await load();
  }

  async function requestCamera() {
    // The landmark net never sees more than HAND_MAX_SIDE. A 720p capture only
    // costs the camera extra decode work.
    const attempts: MediaStreamConstraints[] = [
      {
        audio: false,
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30, max: 30 },
        },
      },
      { audio: false, video: { facingMode: 'user' } },
      { audio: false, video: true },
    ];
    let lastError: unknown;
    for (const constraints of attempts) {
      try {
        return await navigator.mediaDevices.getUserMedia(constraints);
      } catch (error) {
        lastError = error;
        if (error instanceof DOMException && error.name === 'NotAllowedError') {
          throw explain(error);
        }
      }
    }
    throw explain(lastError);
  }

  async function captureBitmap(el: HTMLVideoElement, width: number, height: number) {
    try {
      return await createImageBitmap(el, {
        resizeWidth: width,
        resizeHeight: height,
        resizeQuality: 'low',
      });
    } catch {
      if (!scratchCtx) throw new Error('无法读取镜头画面');
      if (scratch.width !== width || scratch.height !== height) {
        scratch.width = width;
        scratch.height = height;
      }
      scratchCtx.drawImage(el, 0, 0, width, height);
      return createImageBitmap(scratch);
    }
  }

  async function sendFrame(el: HTMLVideoElement, id: number) {
    const { width, height } = fitHandFrame(el.videoWidth, el.videoHeight);
    const bitmap = await captureBitmap(el, width, height);
    if (!worker || id !== frameId) {
      bitmap.close();
      if (id === frameId) busy = false;
      return;
    }
    const message: HostToWorker = { type: 'frame', id, bitmap, width: bitmap.width, height: bitmap.height };
    worker.postMessage(message, [bitmap]);
    window.clearTimeout(frameTimer);
    frameTimer = window.setTimeout(() => {
      if (id !== frameId || !busy) return;
      busy = false;
      noteFrameFailure();
    }, 4000);
  }

  function noteFrame(frameMs: number) {
    cadence.noteFrame(frameMs);
  }

  function detect(now: number): GestureSnapshot {
    if (!running || !video || video.readyState < 2) return last;
    if (!usingWorker && !tracker) return last;
    if (busy || now - lastSent < cadence.intervalMs) return last;
    busy = true;
    lastSent = now;
    const id = ++frameId;
    const el = video;
    pendingAspect = el.videoWidth / Math.max(1, el.videoHeight);
    if (usingWorker && worker) {
      void sendFrame(el, id).catch(() => {
        if (id !== frameId) return;
        busy = false;
        noteFrameFailure();
      });
      return last;
    }
    const active = tracker;
    if (!active) {
      busy = false;
      return last;
    }
    active
      .estimate(el)
      .then((found) => {
        if (id !== frameId) return;
        inferMs = active.inferMs;
        applyHands(found, pendingAspect);
      })
      .catch(() => {})
      .finally(() => {
        if (id === frameId) busy = false;
      });
    return last;
  }

  function info(): HandsInfo {
    return {
      ready: usingWorker || !!tracker,
      phase,
      progressRatio,
      welcome: welcomeText,
      backend: backendName ?? tracker?.backend ?? null,
      warmMs: warmMs || tracker?.warmMs || 0,
      inferMs: usingWorker ? inferMs : tracker?.inferMs ?? inferMs,
      progress: progressText,
      worker: usingWorker,
      intervalMs: cadence.intervalMs,
    };
  }

  return { load, start, detect, noteFrame, onProgress, info };
}
