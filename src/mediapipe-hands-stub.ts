// hand-pose-detection statically imports @mediapipe/hands for its "mediapipe" runtime.
// We only use the tfjs runtime, so this stub keeps the legacy WASM out of the bundle.
export class Hands {
  constructor() {
    throw new Error('mediapipe runtime is not bundled');
  }
}
export const VERSION = 'stub';
