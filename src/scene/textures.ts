import { CanvasTexture, SRGBColorSpace, type Texture } from 'three';

function canvasTexture(canvas: HTMLCanvasElement): Texture {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

type WrapKind = {
  base: string;
  shade: string;
  pattern: string;
  ribbon: string;
  edge: string;
  motif: 'stripe' | 'dot' | 'star' | 'chevron' | 'plaid' | 'holly';
};

const WRAPS: WrapKind[] = [
  { base: '#c81d38', shade: '#8d1024', pattern: '#f0c14d', ribbon: '#f6de8a', edge: '#ffd978', motif: 'stripe' },
  { base: '#0f7a45', shade: '#084e2c', pattern: '#d4af37', ribbon: '#e23b4a', edge: '#b7f0cf', motif: 'dot' },
  { base: '#163a86', shade: '#0c2458', pattern: '#f2d48a', ribbon: '#f3d48a', edge: '#d5e4ff', motif: 'star' },
  { base: '#7a1d3a', shade: '#4c1024', pattern: '#f4efe4', ribbon: '#f7f1e4', edge: '#ffd0dc', motif: 'chevron' },
  { base: '#f4efe6', shade: '#e4d8c4', pattern: '#b4233a', ribbon: '#b4233a', edge: '#c9a15b', motif: 'holly' },
  { base: '#0e6e74', shade: '#08484c', pattern: '#e7c56a', ribbon: '#f0d48a', edge: '#d6fff8', motif: 'plaid' },
];

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function wrapTexture(index: number): Texture {
  const kind = WRAPS[index % WRAPS.length];
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvasTexture(canvas);
  const gradient = ctx.createLinearGradient(0, 0, 256, 256);
  gradient.addColorStop(0, kind.base);
  gradient.addColorStop(1, kind.shade);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);

  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = kind.pattern;
  ctx.fillStyle = kind.pattern;
  if (kind.motif === 'stripe') {
    ctx.lineWidth = 6;
    for (let i = -256; i < 512; i += 28) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 80, 256);
      ctx.stroke();
    }
  } else if (kind.motif === 'dot') {
    for (let y = 16; y < 256; y += 32) {
      for (let x = 16; x < 256; x += 32) {
        ctx.beginPath();
        ctx.arc(x, y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (kind.motif === 'star') {
    for (let y = 28; y < 256; y += 52) {
      for (let x = 28; x < 256; x += 52) {
        ctx.beginPath();
        ctx.moveTo(x, y - 8);
        ctx.lineTo(x + 3, y - 2);
        ctx.lineTo(x + 9, y - 2);
        ctx.lineTo(x + 4, y + 2);
        ctx.lineTo(x + 6, y + 8);
        ctx.lineTo(x, y + 4);
        ctx.lineTo(x - 6, y + 8);
        ctx.lineTo(x - 4, y + 2);
        ctx.lineTo(x - 9, y - 2);
        ctx.lineTo(x - 3, y - 2);
        ctx.closePath();
        ctx.fill();
      }
    }
  } else if (kind.motif === 'chevron') {
    ctx.lineWidth = 5;
    for (let y = 10; y < 256; y += 26) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(128, y + 12);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
  } else if (kind.motif === 'plaid') {
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = kind.pattern;
    for (let i = 0; i < 256; i += 32) ctx.fillRect(i, 0, 10, 256);
    for (let i = 0; i < 256; i += 40) ctx.fillRect(0, i, 256, 8);
  } else {
    ctx.globalAlpha = 0.8;
    for (let y = 24; y < 256; y += 48) {
      for (let x = 20; x < 256; x += 48) {
        ctx.fillStyle = '#1f8a45';
        ctx.beginPath();
        ctx.ellipse(x, y, 8, 4, -0.6, 0, Math.PI * 2);
        ctx.ellipse(x + 8, y + 1, 8, 4, 0.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e23b4a';
        ctx.beginPath();
        ctx.arc(x + 4, y + 1, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();

  const ribbon = ctx.createLinearGradient(0, 0, 0, 256);
  ribbon.addColorStop(0, '#fff6d4');
  ribbon.addColorStop(0.45, kind.ribbon);
  ribbon.addColorStop(1, '#a87520');
  ctx.fillStyle = ribbon;
  ctx.fillRect(108, 0, 40, 256);
  ctx.fillRect(0, 108, 256, 40);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(112, 0, 32, 256);
  ctx.strokeRect(0, 112, 256, 32);

  ctx.strokeStyle = kind.edge;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 8;
  roundRect(ctx, 8, 8, 240, 240, 16);
  ctx.stroke();
  return canvasTexture(canvas);
}

export function mountainTexture(body: string, snow: string): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 1400;
  canvas.height = 460;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvasTexture(canvas);
  const peaks = [70, 150, 96, 220, 130, 260, 150, 210, 120, 240, 170, 200, 110, 180];
  const step = canvas.width / (peaks.length - 1);
  ctx.beginPath();
  ctx.moveTo(0, canvas.height);
  for (let i = 0; i < peaks.length; i++) ctx.lineTo(i * step, canvas.height - peaks[i]);
  ctx.lineTo(canvas.width, canvas.height);
  ctx.closePath();
  ctx.fillStyle = body;
  ctx.fill();
  ctx.fillStyle = snow;
  for (let i = 0; i < peaks.length; i++) {
    const x = i * step;
    const y = canvas.height - peaks[i];
    ctx.beginPath();
    ctx.moveTo(x - 34, y + 42);
    ctx.lineTo(x, y + 1);
    ctx.lineTo(x + 30, y + 48);
    ctx.closePath();
    ctx.fill();
  }
  return canvasTexture(canvas);
}

export function groundTexture(): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvasTexture(canvas);
  const gradient = ctx.createRadialGradient(256, 256, 30, 256, 256, 256);
  gradient.addColorStop(0, 'rgba(176, 196, 214, 0.42)');
  gradient.addColorStop(0.42, 'rgba(120, 142, 166, 0.18)');
  gradient.addColorStop(1, 'rgba(120, 142, 166, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  for (let i = 0; i < 80; i++) {
    ctx.beginPath();
    ctx.arc(Math.random() * 512, Math.random() * 512, Math.random() * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvasTexture(canvas);
}

export function softCircleTexture(): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvasTexture(canvas);
  const gradient = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return canvasTexture(canvas);
}

export function envCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const sky = ctx.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, '#1a4560');
  sky.addColorStop(0.35, '#10243d');
  sky.addColorStop(0.72, '#1a1020');
  sky.addColorStop(1, '#3a2412');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = 'rgba(90, 255, 170, 0.55)';
  ctx.beginPath();
  ctx.ellipse(190, 78, 170, 36, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 214, 120, 0.9)';
  ctx.beginPath();
  ctx.ellipse(330, 150, 78, 26, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(90, 150, 255, 0.45)';
  ctx.beginPath();
  ctx.ellipse(70, 130, 90, 40, 0, 0, Math.PI * 2);
  ctx.fill();
  return canvas;
}
