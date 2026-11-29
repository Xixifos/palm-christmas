/**
 * Stable open / fist / pinch with smoothing and hysteresis.
 * Thresholds follow hand-gesture-kit (enter 0.62, exit 0.42, ~80ms debounce).
 * MIT notice for the adapted math lives in features.ts.
 */
import { computeFeatures } from './features.ts';
import { scoreAll } from './poses.ts';
import type { HandFeatures, HandInput, PoseId } from './types.ts';

const ENTER = 0.62;
const EXIT = 0.42;
const MARGIN = 0.08;
const DEBOUNCE_MS = 80;
const LOST_MS = 280;
const SMOOTH = 0.42;

export type GestureSnapshot = {
  pose: PoseId | null;
  present: boolean;
  scores: Partial<Record<PoseId, number>>;
};

export class GestureEngine {
  pose: PoseId | null = null;
  private candidate: PoseId | null | undefined = undefined;
  private candidateSince = 0;
  private lastSeen = -1;
  private smooth: HandFeatures | null = null;

  update(hands: HandInput[], timeMs: number): GestureSnapshot {
    if (hands.length === 0 || hands[0].landmarks.length !== 21) {
      if (this.lastSeen >= 0 && timeMs - this.lastSeen > LOST_MS) {
        this.pose = null;
        this.candidate = undefined;
        this.smooth = null;
      }
      return { pose: this.pose, present: false, scores: {} };
    }

    this.lastSeen = timeMs;
    const features = this.blend(computeFeatures(hands[0]));
    const scores = scoreAll(features);
    let best: PoseId | null = null;
    let bestScore = 0;
    for (const id of ['pinch', 'open', 'fist'] as const) {
      if (scores[id] > bestScore) {
        best = id;
        bestScore = scores[id];
      }
    }

    const current = this.pose;
    const currentScore = current ? scores[current] : 0;
    let want: PoseId | null = current;
    if (current && currentScore < EXIT) want = null;
    if (best && bestScore >= ENTER && best !== current && (!current || bestScore > currentScore + MARGIN)) {
      want = best;
    }

    if (want !== current) {
      if (this.candidate !== want) {
        this.candidate = want;
        this.candidateSince = timeMs;
      }
      const need = want === null ? DEBOUNCE_MS * 1.6 : DEBOUNCE_MS;
      if (timeMs - this.candidateSince >= need) this.pose = want;
    } else {
      this.candidate = current;
    }

    return { pose: this.pose, present: true, scores };
  }

  private blend(next: HandFeatures): HandFeatures {
    if (!this.smooth) {
      this.smooth = {
        curl: [...next.curl],
        thumbOut: next.thumbOut,
        tipGap: [...next.tipGap],
        spread: [0, 0, 0],
        facing: next.facing,
        openness: next.openness,
      };
      return this.smooth;
    }
    const current = this.smooth;
    for (let i = 0; i < 5; i++) current.curl[i] += (next.curl[i] - current.curl[i]) * SMOOTH;
    for (let i = 0; i < 4; i++) current.tipGap[i] += (next.tipGap[i] - current.tipGap[i]) * SMOOTH;
    current.thumbOut += (next.thumbOut - current.thumbOut) * SMOOTH;
    current.facing += (next.facing - current.facing) * SMOOTH;
    current.openness += (next.openness - current.openness) * SMOOTH;
    return current;
  }
}
