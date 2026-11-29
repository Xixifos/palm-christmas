/**
 * Hand shape features, adapted from the MIT hand-gesture-kit
 * https://github.com/abouchedidxcode/open-source-hands
 * Copyright (c) 2026 abouchedidxcode
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the Software), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import type { HandFeatures, HandInput, Vec3 } from './types.ts';

export const L = {
  WRIST: 0,
  THUMB_CMC: 1,
  THUMB_MCP: 2,
  THUMB_IP: 3,
  THUMB_TIP: 4,
  INDEX_MCP: 5,
  INDEX_PIP: 6,
  INDEX_DIP: 7,
  INDEX_TIP: 8,
  MIDDLE_MCP: 9,
  MIDDLE_PIP: 10,
  MIDDLE_DIP: 11,
  MIDDLE_TIP: 12,
  RING_MCP: 13,
  RING_PIP: 14,
  RING_DIP: 15,
  RING_TIP: 16,
  PINKY_MCP: 17,
  PINKY_PIP: 18,
  PINKY_DIP: 19,
  PINKY_TIP: 20,
} as const;

const CHAINS = [
  [0, 1, 2, 3, 4],
  [0, 5, 6, 7, 8],
  [0, 9, 10, 11, 12],
  [0, 13, 14, 15, 16],
  [0, 17, 18, 19, 20],
] as const;

const FINGER_BEND = { straight: 0.45, curled: 3.1 };
const THUMB_BEND = { straight: 0.35, curled: 1.5 };

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a: Vec3) => Math.sqrt(dot(a, a));
const dist = (a: Vec3, b: Vec3) => len(sub(a, b));

function bend(a: Vec3, b: Vec3, c: Vec3) {
  const u = sub(b, a);
  const v = sub(c, b);
  const lu = len(u);
  const lv = len(v);
  if (lu < 1e-9 || lv < 1e-9) return 0;
  return Math.acos(Math.max(-1, Math.min(1, dot(u, v) / (lu * lv))));
}

function shapePoints(hand: HandInput): Vec3[] {
  if (hand.world && hand.world.length === 21) return hand.world;
  const aspect = hand.aspect ?? 16 / 9;
  return hand.landmarks.map((p) => ({ x: p.x * aspect, y: p.y, z: p.z * aspect * 0.6 }));
}

export function computeFeatures(hand: HandInput): HandFeatures {
  const points = shapePoints(hand);
  const palmLen = Math.max(dist(points[0], points[9]), 1e-6);
  const curl: HandFeatures['curl'] = [0, 0, 0, 0, 0];

  for (let finger = 0; finger < 5; finger++) {
    const chain = CHAINS[finger];
    if (finger === 0) {
      const angle = bend(points[chain[1]], points[chain[2]], points[chain[3]]) + bend(points[chain[2]], points[chain[3]], points[chain[4]]);
      curl[0] = clamp01((angle - THUMB_BEND.straight) / (THUMB_BEND.curled - THUMB_BEND.straight));
    } else {
      const angle =
        0.5 * bend(points[chain[0]], points[chain[1]], points[chain[2]]) +
        bend(points[chain[1]], points[chain[2]], points[chain[3]]) +
        bend(points[chain[2]], points[chain[3]], points[chain[4]]);
      curl[finger] = clamp01((angle - FINGER_BEND.straight) / (FINGER_BEND.curled - FINGER_BEND.straight));
    }
  }

  const thumbReach = Math.min(dist(points[4], points[5]), dist(points[4], points[9]) * 1.15) / palmLen;
  const thumbOut = smooth(0.32, 0.62, thumbReach) * (1 - 0.5 * smooth(0.6, 1, curl[0]));
  const tipGap = [8, 12, 16, 20].map((tip) => dist(points[4], points[tip]) / palmLen) as HandFeatures['tipGap'];
  const openness = 1 - (curl[1] + curl[2] + curl[3] + curl[4]) / 4;

  const wrist = points[0];
  const indexMcp = points[5];
  const pinkyMcp = points[17];
  const nx = (indexMcp.y - wrist.y) * (pinkyMcp.z - wrist.z) - (indexMcp.z - wrist.z) * (pinkyMcp.y - wrist.y);
  const ny = (indexMcp.z - wrist.z) * (pinkyMcp.x - wrist.x) - (indexMcp.x - wrist.x) * (pinkyMcp.z - wrist.z);
  const nz = (indexMcp.x - wrist.x) * (pinkyMcp.y - wrist.y) - (indexMcp.y - wrist.y) * (pinkyMcp.x - wrist.x);
  const nl = Math.hypot(nx, ny, nz) || 1;
  const facing = (hand.handedness === 'Right' ? 1 : -1) * (nz / nl);

  return { curl, thumbOut, tipGap, spread: [0, 0, 0], facing, openness };
}
