/**
 * Pose scores for open palm, fist and pinch.
 * Scoring adapted from the MIT hand-gesture-kit (Apache-style MIT notice in features.ts):
 * https://github.com/abouchedidxcode/open-source-hands
 * Copyright (c) 2026 abouchedidxcode. See features.ts for the full license text.
 *
 * Pinch is measured from thumb-tip to index-tip. GestureRecognizer's canned
 * set has Open_Palm and Closed_Fist, but no pinch, so this stays on landmarks.
 */
import { smooth } from './features.ts';
import type { FingerRule, HandFeatures, PoseDef } from './types.ts';

const pinchOf = (features: HandFeatures, index = 0) => 1 - smooth(0.2, 0.42, features.tipGap[index]);

export const POSES: PoseDef[] = [
  {
    id: 'open',
    fingers: ['ext', 'ext', 'ext', 'ext', 'ext'],
    // Facing is a soft hint. A mirrored selfie should still read as an open palm.
    extra: (features) => 1 - 0.22 * smooth(0.1, -0.35, features.facing),
  },
  {
    id: 'fist',
    fingers: ['any', 'curl', 'curl', 'curl', 'curl'],
    extra: (features) => 1 - 0.6 * smooth(0.55, 0.9, features.thumbOut),
  },
  {
    id: 'pinch',
    fingers: ['any', 'notcurl', 'any', 'any', 'any'],
    extra: (features) => pinchOf(features, 0),
  },
];

export function ruleScore(rule: FingerRule, curl: number, thumbOut: number, thumb: boolean): number {
  if (rule === 'any') return 1;
  const extended = thumb ? thumbOut : 1 - smooth(0.3, 0.62, curl);
  const curled = thumb ? 1 - thumbOut : smooth(0.5, 0.74, curl);
  switch (rule) {
    case 'ext':
      return extended;
    case 'curl':
      return curled;
    case 'notcurl':
      return 1 - curled;
    case 'notext':
      return 1 - extended;
    case 'half':
      return thumb ? 1 : smooth(0.15, 0.32, curl) * (1 - smooth(0.62, 0.8, curl));
    default:
      return 1;
  }
}

export function scorePose(def: PoseDef, features: HandFeatures): number {
  let logSum = 0;
  let count = 0;
  let worst = 1;
  const add = (value: number) => {
    const safe = Math.max(1e-4, value);
    logSum += Math.log(safe);
    count += 1;
    if (safe < worst) worst = safe;
  };
  for (let i = 0; i < 5; i++) {
    const rule = def.fingers[i];
    if (rule !== 'any') add(ruleScore(rule, features.curl[i], features.thumbOut, i === 0));
  }
  if (def.extra) add(def.extra(features));
  const geometric = count ? Math.sqrt(Math.exp(logSum / count) * worst) : 0;
  return Math.min(1, geometric * (0.93 + 0.01 * count));
}

export function scoreAll(features: HandFeatures): Record<PoseDef['id'], number> {
  return {
    open: scorePose(POSES[0], features),
    fist: scorePose(POSES[1], features),
    pinch: scorePose(POSES[2], features),
  };
}
