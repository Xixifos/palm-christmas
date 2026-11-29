import { GestureEngine, type GestureSnapshot } from './gestures/engine.ts';
import type { HandInput } from './gestures/types.ts';
import type { LoadProgress, Tracker } from './handpose.ts';

const debug = new URLSearchParams(location.search).has('debug');
const empty: GestureSnapshot = { pose: null, present: false, scores: {} };

export type HandsInfo = {
  ready: boolean;
  backend: string | null;
  warmMs: number;
  inferMs: number;
  progress: string;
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
  let tracker: Tracker | null = null;
  let loading: Promise<void> | null = null;
  let video: HTMLVideoElement | null = null;
  let running = false;
  let busy = false;
  let last = empty;
  let progressText = '正在准备手势识别…';
  const listeners = new Set<(text: string) => void>();

  function emit(text: string) {
    progressText = text;
    for (const listener of listeners) listener(text);
  }

  function onProgress(listener: (text: string) => void) {
    listeners.add(listener);
    listener(progressText);
    return () => listeners.delete(listener);
  }

  async function load() {
    if (tracker) return;
    if (loading) return loading;
    loading = (async () => {
      emit('正在下载识别程序…');
      let mod: typeof import('./handpose.ts');
      try {
        mod = await import('./handpose.ts');
      } catch {
        throw new Error('识别程序下载失败，请检查网络后刷新。');
      }
      tracker = await mod.loadHandpose((progress) => emit(describe(progress)));
      emit('手势识别已就绪');
    })().catch((error: unknown) => {
      loading = null;
      const message =
        error instanceof Error && error.message
          ? `手势模型没加载成功：${error.message}`
          : '手势模型没加载成功，请刷新后再试。';
      emit(message);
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
    const attempts: MediaStreamConstraints[] = [
      {
        audio: false,
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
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

  function detect(_now: number): GestureSnapshot {
    if (!running || !tracker || !video || video.readyState < 2) return last;
    if (!busy) {
      busy = true;
      const el = video;
      const aspect = el.videoWidth / Math.max(1, el.videoHeight);
      tracker
        .estimate(el)
        .then((found) => {
          const hands: HandInput[] = found.map((hand) => ({
            landmarks: hand.landmarks,
            world: hand.world,
            handedness: hand.handedness,
            aspect,
          }));
          last = engine.update(hands, performance.now());
          if (debug) (window as unknown as { __palmHands?: HandInput[] }).__palmHands = hands;
        })
        .catch(() => {})
        .finally(() => {
          busy = false;
        });
    }
    return last;
  }

  function info(): HandsInfo {
    return {
      ready: !!tracker,
      backend: tracker?.backend ?? null,
      warmMs: tracker?.warmMs ?? 0,
      inferMs: tracker?.inferMs ?? 0,
      progress: progressText,
    };
  }

  return { load, start, detect, onProgress, info };
}
