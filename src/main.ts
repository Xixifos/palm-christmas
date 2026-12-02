import './style.css';
import { createScene } from './scene/createScene.ts';
import { createHands } from './hands.ts';
import { decideEntry } from './loadProgress.ts';
import { SquareCrop, readImageFile } from './photo.ts';
import { createGiftFlight } from './giftFlight.ts';
import type { PoseId } from './gestures/types.ts';

const stage = byId<HTMLElement>('stage');
const welcome = byId<HTMLElement>('welcome');
const hud = byId<HTMLElement>('hud');
const statusEl = byId<HTMLElement>('status');
const startBtn = byId<HTMLButtonElement>('start-btn');
const pickBtn = byId<HTMLButtonElement>('pick-btn');
const replaceBtn = byId<HTMLButtonElement>('replace-btn');
const clearBtn = byId<HTMLButtonElement>('clear-btn');
const previewBtn = byId<HTMLButtonElement>('preview-btn');
const fileInput = byId<HTMLInputElement>('file');
const cam = byId<HTMLVideoElement>('cam');
const reveal = byId<HTMLElement>('reveal');
const revealPhoto = byId<HTMLImageElement>('reveal-photo');
const revealGift = byId<HTMLElement>('reveal-gift');
const cropper = byId<HTMLElement>('cropper');
const cropCanvas = byId<HTMLCanvasElement>('crop-canvas');
const zoom = byId<HTMLInputElement>('zoom');
const cropConfirm = byId<HTMLButtonElement>('crop-confirm');
const cropRechoose = byId<HTMLButtonElement>('crop-rechoose');
const cropCancel = byId<HTMLButtonElement>('crop-cancel');
const toastEl = byId<HTMLElement>('toast');
const debugEl = byId<HTMLElement>('debug');
const hudPanel = byId<HTMLElement>('hud-panel');
const hudToggle = byId<HTMLButtonElement>('hud-toggle');
const hudToggleText = byId<HTMLElement>('hud-toggle-text');
const insecure = byId<HTMLElement>('insecure');
const boot = byId<HTMLElement>('boot');
const bootTrack = byId<HTMLElement>('boot-track');
const bootFill = byId<HTMLElement>('boot-fill');
const bootLabel = byId<HTMLElement>('boot-label');
const bootPct = byId<HTMLElement>('boot-pct');
const bootHold = byId<HTMLElement>('boot-hold');

const scene = createScene(stage);
const flight = createGiftFlight(reveal, reveal.querySelector<HTMLElement>('.reveal-card')!);
let landTimer = 0;
const hands = createHands();
const debug = new URLSearchParams(location.search).has('debug');
if (debug) debugEl.hidden = false;
if (!window.isSecureContext) insecure.hidden = false;

let experienceStarted = false;
let entryRequested = false;
/** They tapped start before the detector was ready. Stay on the welcome sheet. */
let promptStart = false;
let cameraOn = false;
let hasPhoto = false;
let shown: PoseId | null = null;
let source: 'cam' | 'key' = 'key';
let crop: SquareCrop | null = null;
let toastTimer = 0;
let dragging = false;
let lastX = 0;
let lastY = 0;

const HUD_COLLAPSED_KEY = 'palm-christmas-hud-collapsed';
// The export peaks near -3 dB, so a linear gain around a third stays under the scene.
const BGM_VOLUME = 0.35;
const BGM_URL = `${import.meta.env.BASE_URL}bgm.mp3`;
// No src yet: preload "none" keeps the 3.8 MB file off the wire until 直接开始.
const bgm = new Audio();
bgm.loop = true;
bgm.preload = 'none';
bgm.volume = BGM_VOLUME;
let bgmStarted = false;

hands.onProgress((text) => {
  paintBoot();
  if (cameraOn && experienceStarted && !hands.info().ready) setStatus(text);
});

// Start the hand-pose stack while the welcome sheet is up. The bar tracks
// this load; camera permission stays on the tap that actually enters.
void hands.load().catch((error: unknown) => {
  toast(error instanceof Error ? error.message : '手势模型没加载成功', true);
});

startBtn.addEventListener('click', () => {
  requestEnter();
});
hudToggle.addEventListener('click', () => {
  setHudCollapsed(hudToggle.getAttribute('aria-expanded') === 'true');
});
setHudCollapsed(readHudCollapsed());
document.addEventListener('visibilitychange', () => {
  if (!bgmStarted) return;
  if (document.hidden) bgm.pause();
  else void bgm.play().catch(() => {});
});
pickBtn.addEventListener('click', () => fileInput.click());
replaceBtn.addEventListener('click', () => fileInput.click());
clearBtn.addEventListener('click', () => {
  clearPhoto();
});
previewBtn.addEventListener('click', () => {
  const on = !cam.classList.contains('on');
  cam.classList.toggle('on', on);
  previewBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
  previewBtn.textContent = on ? '关闭预览' : '镜头预览';
});
fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  fileInput.value = '';
  if (!file) return;
  void openFile(file);
});
cropConfirm.addEventListener('click', () => confirmCrop());
cropCancel.addEventListener('click', () => closeCropper(false));
cropRechoose.addEventListener('click', () => fileInput.click());
zoom.addEventListener('input', () => crop?.setZoom(Number(zoom.value)));
cropCanvas.addEventListener('pointerdown', (event) => {
  dragging = true;
  lastX = event.clientX;
  lastY = event.clientY;
  cropCanvas.setPointerCapture(event.pointerId);
});
cropCanvas.addEventListener('pointermove', (event) => {
  if (!dragging || !crop) return;
  crop.panBy(event.clientX - lastX, event.clientY - lastY);
  lastX = event.clientX;
  lastY = event.clientY;
});
cropCanvas.addEventListener('pointerup', () => {
  dragging = false;
});
cropCanvas.addEventListener('pointercancel', () => {
  dragging = false;
});
cropCanvas.addEventListener(
  'wheel',
  (event) => {
    if (!crop) return;
    event.preventDefault();
    const next = crop.zoom + (event.deltaY < 0 ? 0.08 : -0.08);
    zoom.value = next.toFixed(2);
    crop.setZoom(next);
  },
  { passive: false },
);

window.addEventListener('keydown', (event) => {
  if (event.repeat || modalOpen() || isTyping(event.target)) return;
  const key = event.key.toLowerCase();
  if (key === 'f') applyPose('fist', 'key');
  if (key === 'o') applyPose('open', 'key');
  if (key === 'p') applyPose('pinch', 'key');
});
window.addEventListener('keyup', (event) => {
  if (event.key.toLowerCase() !== 'p' || source !== 'key' || shown !== 'pinch') return;
  applyPose(scene.getMode() === 'vortex' ? 'open' : 'fist', 'key');
});
window.addEventListener('resize', () => scene.resize(window.innerWidth, window.innerHeight));

const demo = new URLSearchParams(location.search).get('demo');
if (demo === 'vortex' || demo === 'tree' || demo === 'pinch' || demo === 'photo') {
  welcome.hidden = true;
  hud.hidden = false;
  experienceStarted = true;
  if (demo === 'photo') {
    void sampleImage().then((image) => {
      const snap = new SquareCrop(image, cropCanvas).confirm();
      usePhoto(snap);
      applyPose('pinch', 'key');
    });
  } else if (demo === 'vortex') applyPose('open', 'key');
  else if (demo === 'pinch') applyPose('pinch', 'key');
  else applyPose('fist', 'key');
} else if (demo === 'crop') {
  void sampleImage().then((image) => openCropper(image));
}

let last = performance.now();
requestAnimationFrame(function frame(now: number) {
  const raw = now - last;
  const dt = Math.min(0.05, raw / 1000);
  last = now;
  // Resize before drawing, then submit the frame before starting inference,
  // so a main-thread fallback cannot delay the frame it is competing with.
  scene.observe(raw);
  scene.tick(dt);
  if (cameraOn && experienceStarted) {
    hands.noteFrame(raw);
    if (!modalOpen()) {
      const snap = hands.detect(now);
      if (debug) {
        const scores = snap.scores;
        const info = hands.info();
        const perf = scene.stats();
        debugEl.textContent = `pose ${snap.pose ?? '—'} present ${snap.present}\nopen ${num(scores.open)} fist ${num(scores.fist)} pinch ${num(scores.pinch)}\n${info.backend ?? '—'} ${info.worker ? 'worker' : 'main'} warm ${Math.round(info.warmMs)}ms infer ${Math.round(info.inferMs)}ms every ${Math.round(info.intervalMs)}ms\ntier ${perf.tier} scale ${perf.renderScale.toFixed(2)} bloom ${perf.bloom ? 'on' : 'off'} points ${Math.round(perf.particles * 100)}%`;
      }
      if (snap.present) applyPose(snap.pose, 'cam');
      else if (source === 'cam') applyPose(null, 'cam');
    }
  }
  requestAnimationFrame(frame);
});

async function startExperience() {
  enableBgm();
  if (experienceStarted && cameraOn) return;
  experienceStarted = true;
  welcome.hidden = true;
  hud.hidden = false;
  startBtn.disabled = true;
  setStatus('正在准备手势识别…');
  try {
    await hands.start(cam, {
      onCameraReady() {
        cameraOn = true;
        // Preview stays off by default (phones too); the 镜头预览 button turns it on.
        setStatus(hands.info().progress);
      },
    });
    setStatus('把右手伸到镜头前');
  } catch (error) {
    if (cameraOn) {
      setStatus('镜头已打开，但手势识别还没准备好，请刷新后再试');
    } else {
      setStatus('镜头未开启');
    }
    toast(error instanceof Error ? error.message : '打不开摄像头', true);
  }
}

async function openFile(file: File) {
  try {
    openCropper(await readImageFile(file));
  } catch (error) {
    toast(error instanceof Error ? error.message : '读取图片失败');
  }
}

function openCropper(image: HTMLImageElement) {
  crop = new SquareCrop(image, cropCanvas);
  zoom.value = '1';
  cropConfirm.textContent = experienceStarted ? '确认使用' : '确认并开始';
  welcome.hidden = true;
  cropper.hidden = false;
}

function confirmCrop() {
  if (!crop) return;
  const snap = crop.confirm();
  const begin = !experienceStarted;
  usePhoto(snap);
  closeCropper(true);
  if (begin) requestEnter();
}

function closeCropper(confirmed: boolean) {
  crop = null;
  cropper.hidden = true;
  if (!confirmed && !experienceStarted) welcome.hidden = false;
}

function usePhoto(canvas: HTMLCanvasElement) {
  revealPhoto.src = canvas.toDataURL('image/jpeg', 0.92);
  hasPhoto = true;
  revealPhoto.hidden = shown !== 'pinch';
  revealGift.hidden = shown !== 'pinch' || hasPhoto;
  replaceBtn.textContent = '更换照片';
  clearBtn.hidden = false;
}

function clearPhoto() {
  revealPhoto.removeAttribute('src');
  hasPhoto = false;
  revealPhoto.hidden = true;
  revealGift.hidden = shown !== 'pinch';
  replaceBtn.textContent = '上传照片';
  clearBtn.hidden = true;
}

function applyPose(pose: PoseId | null, from: 'cam' | 'key') {
  source = from;
  if (pose === shown && pose !== null) return;
  shown = pose;
  if (pose === 'pinch') {
    const photo = hasPhoto;
    revealPhoto.hidden = !photo;
    revealGift.hidden = photo;
    window.clearTimeout(landTimer);
    reveal.classList.add('show');
    reveal.setAttribute('aria-hidden', 'false');
    // Lift a real gift out of the tree and fly the card from there.
    flight.launch(scene.liftGift());
    setStatus(photo ? '捏合 · 你的照片' : '捏合 · 一份礼物');
    return;
  }
  const wasShown = reveal.classList.contains('show');
  flight.cancel();
  reveal.classList.remove('show');
  reveal.setAttribute('aria-hidden', 'true');
  if (wasShown) {
    window.clearTimeout(landTimer);
    // Put the gift back once the card has faded out.
    landTimer = window.setTimeout(() => scene.landGift(), 360);
  }
  if (pose === 'open') {
    scene.setMode('vortex');
    setStatus('张掌 · 星河散开');
  } else if (pose === 'fist') {
    scene.setMode('tree');
    setStatus('握拳 · 圣诞树');
  } else if (experienceStarted) {
    setStatus(cameraOn ? '把右手伸到镜头前' : '镜头未开启');
  }
}

function modalOpen() {
  return !cropper.hidden;
}

function setStatus(text: string) {
  statusEl.textContent = text;
}

function requestEnter() {
  const decision = decideEntry(hands.info());
  if (decision === 'enter') {
    if (entryRequested) return;
    entryRequested = true;
    promptStart = false;
    paintBoot();
    void startExperience();
    return;
  }
  // The tap is too early. Keep the welcome sheet up and do not start music or the camera.
  promptStart = true;
  welcome.hidden = false;
  if (decision === 'retry') {
    void hands.load().catch((error: unknown) => {
      toast(error instanceof Error ? error.message : '手势模型没加载成功', true);
    });
  }
  paintBoot();
}

function paintBoot() {
  const info = hands.info();
  const ratio = info.ready ? 1 : Math.min(info.progressRatio, 0.97);
  const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
  bootFill.style.width = `${pct}%`;
  bootPct.textContent = `${pct}%`;
  const state = info.phase === 'error' ? 'error' : info.ready ? 'ready' : promptStart ? 'waiting' : 'loading';
  boot.dataset.state = state;
  bootTrack.setAttribute('aria-valuenow', String(pct));
  bootTrack.setAttribute('aria-valuetext', `${info.welcome} ${pct}%`);
  bootLabel.textContent = info.welcome;
  welcome.setAttribute('aria-busy', info.ready ? 'false' : 'true');
  if (!promptStart) {
    bootHold.textContent = '';
    return;
  }
  if (info.phase === 'error') bootHold.textContent = '还不能开始。再点一次会重新加载。';
  else if (info.ready) bootHold.textContent = '好了。再点一次「直接开始」就进入。';
  else if (hasPhoto) bootHold.textContent = '识别还没好，先留在这里。照片只留在本机，好了之后再点一次「直接开始」。';
  else bootHold.textContent = '识别还没好，先留在这里。好了之后再点一次「直接开始」。';
}

function readHudCollapsed() {
  try {
    return localStorage.getItem(HUD_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

function setHudCollapsed(collapsed: boolean) {
  hud.classList.toggle('is-collapsed', collapsed);
  hudPanel.hidden = collapsed;
  hudToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  hudToggle.setAttribute('aria-label', collapsed ? '展开操作栏' : '收起操作栏');
  hudToggleText.textContent = collapsed ? '展开' : '收起';
  try {
    localStorage.setItem(HUD_COLLAPSED_KEY, collapsed ? '1' : '0');
  } catch {
    // Storage can be blocked; the button still works until the page reloads.
  }
}

function markBgmStarted() {
  bgmStarted = true;
  if (document.hidden) bgm.pause();
}

function playBgm() {
  const pending = bgm.play();
  if (pending === undefined) {
    markBgmStarted();
    return;
  }
  void pending.then(markBgmStarted).catch(() => {
    // Still buffering, or the new src was not ready for this play() call.
    // Start once the browser can decode, and never surface a rejection.
    if (bgmStarted || document.hidden || !bgm.src) return;
    const retry = () => {
      void bgm.play().then(markBgmStarted).catch(() => {});
    };
    if (bgm.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) retry();
    else bgm.addEventListener('canplay', retry, { once: true });
  });
}

function enableBgm() {
  // Assign src and play in this tap. iOS only allows playback from the gesture,
  // and the file must not start downloading beside the hand-pose models.
  // preload stays "none" until here; switching it on makes the download begin
  // even while play() is still waiting for the first bytes.
  if (!bgm.getAttribute('src')) {
    bgm.preload = 'auto';
    bgm.src = BGM_URL;
  }
  playBgm();
}

function toast(message: string, sticky = false) {
  toastEl.hidden = false;
  toastEl.textContent = message;
  window.clearTimeout(toastTimer);
  if (!sticky) toastTimer = window.setTimeout(() => {
    toastEl.hidden = true;
  }, 4600);
}

function isTyping(target: EventTarget | null) {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
}

function num(value: number | undefined) {
  return value === undefined ? '—' : value.toFixed(2);
}

function byId<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`缺少 #${id}`);
  return node as T;
}

async function sampleImage() {
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 900;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法生成预览');
  const gradient = ctx.createLinearGradient(0, 0, 1600, 900);
  gradient.addColorStop(0, '#143a6b');
  gradient.addColorStop(1, '#f0c14d');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1600, 900);
  ctx.fillStyle = '#fff8ea';
  ctx.font = '140px serif';
  ctx.fillText('平安夜', 160, 520);
  ctx.beginPath();
  ctx.arc(1180, 280, 120, 0, Math.PI * 2);
  ctx.fillStyle = '#e23b4a';
  ctx.fill();
  const image = new Image();
  image.src = canvas.toDataURL('image/jpeg', 0.9);
  await image.decode();
  return image;
}
