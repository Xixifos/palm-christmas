export type Vec3 = { x: number; y: number; z: number };

export type Handedness = 'Left' | 'Right';

export type HandInput = {
  landmarks: Vec3[];
  world?: Vec3[];
  handedness: Handedness;
  aspect?: number;
};

export type HandFeatures = {
  curl: [number, number, number, number, number];
  thumbOut: number;
  tipGap: [number, number, number, number];
  spread: [number, number, number];
  facing: number;
  openness: number;
};

export type FingerRule = 'any' | 'ext' | 'curl' | 'notcurl' | 'notext' | 'half';

export type PoseId = 'open' | 'fist' | 'pinch';

export type PoseDef = {
  id: PoseId;
  fingers: [FingerRule, FingerRule, FingerRule, FingerRule, FingerRule];
  extra?: (features: HandFeatures) => number;
};
