/**
 * Procedural 21-point hands for tests, adapted from the MIT hand-gesture-kit.
 * Copyright (c) 2026 abouchedidxcode. Full license text: src/gestures/features.ts.
 * https://github.com/abouchedidxcode/open-source-hands
 */
import { L } from './features.ts';
import type { HandInput, Vec3 } from './types.ts';

export type HandPose = {
  curl: [number, number, number, number, number];
  pinch: number;
  roll?: number;
  spread?: number;
};

export const SYNTHETIC_POSES = {
  open: { curl: [0, 0, 0, 0, 0], pinch: 0 },
  fist: { curl: [1, 1, 1, 1, 1], pinch: 0 },
  pinch: { curl: [0, 0.5, 0.35, 0.4, 0.45], pinch: 1 },
  ok: { curl: [0, 0.5, 0, 0, 0], pinch: 1 },
} satisfies Record<string, HandPose>;

type V3 = [number, number, number];

const FINGERS: { mcp: V3; dir: number; seg: [number, number, number] }[] = [
  { mcp: [-0.24, 0.96, 0], dir: 97, seg: [0.48, 0.28, 0.22] },
  { mcp: [0, 1, 0], dir: 90, seg: [0.52, 0.32, 0.24] },
  { mcp: [0.19, 0.95, 0], dir: 84, seg: [0.48, 0.3, 0.22] },
  { mcp: [0.36, 0.84, 0], dir: 76, seg: [0.38, 0.22, 0.2] },
];
const FLEX = [75, 100, 70];
const THUMB_OPEN: V3[] = [
  [-0.22, 0.18, 0],
  [-0.48, 0.36, -0.02],
  [-0.71, 0.52, -0.03],
  [-0.91, 0.66, -0.04],
];
const THUMB_TUCK: V3[] = [
  [-0.2, 0.18, -0.02],
  [-0.38, 0.45, -0.12],
  [-0.3, 0.72, -0.3],
  [-0.08, 0.86, -0.42],
];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export function handShape(pose: HandPose): V3[] {
  const out: V3[] = new Array(21);
  out[L.WRIST] = [0, 0, 0];
  for (let finger = 0; finger < 4; finger++) {
    const { mcp, seg } = FINGERS[finger];
    const dir = 90 + (FINGERS[finger].dir - 90) * (pose.spread ?? 1);
    let curl = pose.curl[finger + 1];
    if (finger === 0) curl = Math.max(curl, 0.5 * pose.pinch);
    const base = L.INDEX_MCP + finger * 4;
    out[base] = mcp;
    const dx = Math.cos((dir * Math.PI) / 180);
    const dy = Math.sin((dir * Math.PI) / 180);
    let point = mcp;
    let phi = 0;
    for (let segment = 0; segment < 3; segment++) {
      phi += (FLEX[segment] * curl * Math.PI) / 180;
      const cs = Math.cos(phi);
      const sn = Math.sin(phi);
      point = [point[0] + seg[segment] * dx * cs, point[1] + seg[segment] * dy * cs, point[2] - seg[segment] * sn];
      out[base + 1 + segment] = point;
    }
  }
  for (let i = 0; i < 4; i++) out[L.THUMB_CMC + i] = lerp3(THUMB_OPEN[i], THUMB_TUCK[i], pose.curl[0]);
  if (pose.pinch > 0) {
    const indexTip = out[L.INDEX_TIP];
    const target: V3 = [indexTip[0] - 0.07, indexTip[1] - 0.06, indexTip[2] + 0.02];
    const tip = out[L.THUMB_TIP];
    const delta: V3 = [target[0] - tip[0], target[1] - tip[1], target[2] - tip[2]];
    const weight = [0.15, 0.4, 0.7, 1];
    for (let i = 0; i < 4; i++) {
      const k = weight[i] * pose.pinch;
      const q = out[L.THUMB_CMC + i];
      out[L.THUMB_CMC + i] = [q[0] + delta[0] * k, q[1] + delta[1] * k, q[2] + delta[2] * k];
    }
  }
  if (pose.roll) {
    const c = Math.cos(pose.roll);
    const s = Math.sin(pose.roll);
    for (let i = 0; i < 21; i++) {
      const [x, y, z] = out[i];
      out[i] = [x * c - y * s, x * s + y * c, z];
    }
  }
  return out;
}

export function syntheticHand(x: number, y: number, pose: HandPose, aspect = 16 / 9): HandInput {
  const scale = 0.2;
  const shape = handShape(pose);
  const midX = (shape[L.THUMB_TIP][0] + shape[L.INDEX_TIP][0]) / 2;
  const midY = (shape[L.THUMB_TIP][1] + shape[L.INDEX_TIP][1]) / 2;
  const landmarks: Vec3[] = shape.map(([lx, ly, lz]) => ({
    x: x + ((lx - midX) * scale) / aspect,
    y: y - (ly - midY) * scale,
    z: lz * scale,
  }));
  const palm = [L.WRIST, L.INDEX_MCP, L.MIDDLE_MCP, L.RING_MCP, L.PINKY_MCP];
  let cx = 0;
  let cy = 0;
  for (const index of palm) {
    cx += landmarks[index].x;
    cy += landmarks[index].y;
  }
  cx /= palm.length;
  cy /= palm.length;
  return {
    landmarks: landmarks.map((p) => ({ x: p.x + x - cx, y: p.y + y - cy, z: p.z })),
    handedness: 'Right',
    aspect,
  };
}
