export type WireLandmark = { x: number; y: number; z: number };

export type WireHand = {
  landmarks: WireLandmark[];
  world?: WireLandmark[];
  handedness: 'Left' | 'Right';
  score: number;
};

export type LoadProgressMessage =
  | { stage: 'download'; loaded: number; total: number }
  | { stage: 'init'; backend: string; step: string };

export type HostToWorker =
  | { type: 'load'; backend: string | null }
  | { type: 'frame'; id: number; bitmap: ImageBitmap; width: number; height: number };

export type WorkerToHost =
  | { type: 'progress'; progress: LoadProgressMessage }
  | { type: 'ready'; backend: string; warmMs: number }
  | { type: 'error'; message: string }
  | { type: 'hands'; id: number; hands: WireHand[]; inferMs: number }
  | { type: 'frame-error'; id: number };
