/**
 * Maps real hand-pose startup stages onto one bar.
 * The ratio reaches 1 only when the caller marks the detector ready.
 */

export const INIT_STEPS = {
  backend: '启动计算后端',
  model: '载入模型',
  warm: '预热',
} as const;

export type LoadStage =
  | { stage: 'script' }
  | { stage: 'download'; loaded: number; total: number }
  | { stage: 'init'; backend: string; step: string };

export type RecognitionPhase = 'loading' | 'ready' | 'error';

export type EntryDecision = 'enter' | 'wait' | 'retry';

/** Highest ratio while work is still in flight. Ready is the only path to 1. */
export const LOAD_PROGRESS_CAP = 0.97;

const SCRIPT_RATIO = 0.08;
const DOWNLOAD_START = 0.12;
const DOWNLOAD_END = 0.62;

const INIT_RATIO: Record<string, number> = {
  [INIT_STEPS.backend]: 0.74,
  [INIT_STEPS.model]: 0.86,
  [INIT_STEPS.warm]: 0.96,
};

export function stageRatio(progress: LoadStage): number {
  if (progress.stage === 'script') return SCRIPT_RATIO;
  if (progress.stage === 'download') {
    const total = progress.total > 0 ? progress.total : 0;
    const frac = total > 0 ? Math.min(1, Math.max(0, progress.loaded / total)) : 0;
    return DOWNLOAD_START + (DOWNLOAD_END - DOWNLOAD_START) * frac;
  }
  return INIT_RATIO[progress.step] ?? 0.8;
}

/** Move forward within one attempt. Pass `ready` only after warmup succeeds. */
export function advanceLoadRatio(current: number, next: number, ready = false): number {
  if (ready) return 1;
  const capped = Math.min(LOAD_PROGRESS_CAP, Math.max(0, next));
  return Math.max(0, current, capped);
}

/**
 * Enter only when the detector is ready.
 * A failed load can be retried from the welcome sheet; everything else waits.
 */
export function decideEntry(state: { ready: boolean; phase: RecognitionPhase }): EntryDecision {
  if (state.ready) return 'enter';
  if (state.phase === 'error') return 'retry';
  return 'wait';
}

/** Byte counts without a second percent — the bar already shows overall progress. */
export function downloadWelcome(loaded: number, total: number): string {
  const done = (Math.max(0, loaded) / 1048576).toFixed(1);
  const all = (Math.max(0, total) / 1048576).toFixed(1);
  return `正在下载手势模型（${done}/${all} MB）`;
}
