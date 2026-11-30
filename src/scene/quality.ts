/**
 * Steps scene cost from measured frame time.
 * Tier 3 is the full scene (the resolution the page already draws).
 * Lower tiers shrink the buffers, the bloom chain, and the point sprites,
 * then climb back once frames are cheap again. Nothing here is device-specific.
 */
export type QualityTier = 0 | 1 | 2 | 3;

export type QualityProfile = {
  tier: QualityTier;
  /** Multiplier on the CSS size of the WebGL buffers. 1 is today's scene. */
  renderScale: number;
  /** Fraction of the composer size given to the bloom pass. 0 turns bloom off. */
  bloomScale: number;
  /** Multiplier on the authored bloom strength. */
  bloomGain: number;
  /** Fraction of decorative point sprites to draw. */
  particleScale: number;
};

const PROFILES: readonly QualityProfile[] = [
  { tier: 0, renderScale: 0.5, bloomScale: 0, bloomGain: 0, particleScale: 0.4 },
  { tier: 1, renderScale: 0.68, bloomScale: 0.5, bloomGain: 0.6, particleScale: 0.6 },
  { tier: 2, renderScale: 0.84, bloomScale: 0.75, bloomGain: 0.85, particleScale: 0.82 },
  { tier: 3, renderScale: 1, bloomScale: 1, bloomGain: 1, particleScale: 1 },
];

const WARMUP_MS = 800;
const HITCH_MS = 90;
const SLOW_MS = 28;
const FAST_MS = 18;
const DROP_AFTER_MS = 520;
const RISE_AFTER_MS = 1800;
const COOLDOWN_MS = 1000;

export function createQualityLadder() {
  let tier: QualityTier = 3;
  let elapsed = 0;
  let cooldown = 0;
  let slow = 0;
  let fast = 0;

  function observe(frameMs: number) {
    if (!(frameMs > 0) || frameMs > 250) return false;
    const step = Math.min(frameMs, 50);
    elapsed += step;
    if (cooldown > 0) {
      cooldown = Math.max(0, cooldown - step);
      return false;
    }
    if (elapsed < WARMUP_MS) return false;
    // One long task (shader compile, a GC pause) is not sustained load.
    if (frameMs > HITCH_MS) return false;

    if (frameMs > SLOW_MS) {
      slow += frameMs;
      fast = 0;
    } else if (frameMs < FAST_MS) {
      fast += frameMs;
      slow = 0;
    } else {
      slow *= 0.8;
      fast *= 0.8;
    }

    if (slow > DROP_AFTER_MS && tier > 0) {
      tier = (tier - 1) as QualityTier;
      slow = 0;
      fast = 0;
      cooldown = COOLDOWN_MS;
      return true;
    }
    if (fast > RISE_AFTER_MS && tier < 3) {
      tier = (tier + 1) as QualityTier;
      slow = 0;
      fast = 0;
      cooldown = COOLDOWN_MS;
      return true;
    }
    return false;
  }

  return {
    observe,
    profile(): QualityProfile {
      return PROFILES[tier];
    },
  };
}

/**
 * Keeps a short gap between hand-pose runs while frames are missing their budget,
 * and closes the gap again once rendering is cheap. A floor above zero is for the
 * WebGL inference backend, which shares the GPU with the scene.
 */
export function createInferCadence() {
  let intervalMs = 0;
  let floorMs = 0;
  let smooth = 16;

  function noteFrame(frameMs: number) {
    if (!(frameMs > 0) || frameMs > 250) return;
    const sample = Math.min(frameMs, 80);
    smooth = smooth * 0.8 + sample * 0.2;
    if (smooth > 30) intervalMs = Math.min(120, intervalMs + 4);
    else if (smooth < FAST_MS) intervalMs = Math.max(floorMs, intervalMs - 3);
    if (intervalMs < floorMs) intervalMs = floorMs;
  }

  function setFloor(ms: number) {
    floorMs = Math.max(0, ms);
    if (intervalMs < floorMs) intervalMs = floorMs;
  }

  return {
    noteFrame,
    setFloor,
    get intervalMs() {
      return intervalMs;
    },
  };
}
