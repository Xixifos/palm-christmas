/**
 * Longest side of the image handed to the lite hand model.
 * The detector resizes its input to 192×192 and the landmark net to 224×224,
 * so a larger camera frame only adds a copy and a downsample.
 */
export const HAND_MAX_SIDE = 384;

export function fitHandFrame(srcW: number, srcH: number) {
  const scale = Math.min(1, HAND_MAX_SIDE / Math.max(1, srcW, srcH));
  return {
    width: Math.max(1, Math.round(srcW * scale)),
    height: Math.max(1, Math.round(srcH * scale)),
  };
}
