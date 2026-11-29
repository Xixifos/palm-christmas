import type { Material, MeshStandardMaterial, WebGLProgramParametersWithUniforms } from 'three';

export const swirlUniforms = {
  uTime: { value: 0 },
  uAssemble: { value: 1 },
  uGather: { value: 0 },
};

const INSTANCE_DECL = /* glsl */ `
attribute vec4 aOrbit;
attribute float aPhase;
uniform float uTime;
uniform float uAssemble;
uniform float uGather;
`;

const INSTANCE_PROJECT = /* glsl */ `
vec3 treePos = position;
vec3 iScale = vec3(1.0);
#ifdef USE_INSTANCING
  treePos = (instanceMatrix * vec4(position, 1.0)).xyz;
  iScale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
#endif
float ang = aOrbit.x + uTime * aOrbit.w * (1.0 + uGather * 2.7);
float wave = 0.86 + 0.14 * sin(uTime * 0.82 + aPhase);
float gather = clamp(uGather, 0.0, 1.0);
float r = aOrbit.y * mix(1.0, 0.045, gather) * wave;
float lift = sin(uTime * 0.52 + aPhase * 1.3) * 0.48 * (1.0 - gather);
float side = sin(uTime * 1.15 + aPhase) * 0.22 * (1.0 - gather);
vec3 vortexCenter = vec3(cos(ang) * r - sin(ang) * side, aOrbit.z + lift, sin(ang) * r + cos(ang) * side);
float spin = uTime * (0.7 + aPhase * 0.13);
float cs = cos(spin);
float sn = sin(spin);
vec3 local = position * iScale;
vec3 tumbled = vec3(cs * local.x + sn * local.z, local.y, -sn * local.x + cs * local.z);
float cs2 = cos(spin * 0.62);
float sn2 = sin(spin * 0.62);
tumbled = vec3(tumbled.x, cs2 * tumbled.y - sn2 * tumbled.z, sn2 * tumbled.y + cs2 * tumbled.z);
float k = clamp(uAssemble, 0.0, 1.0);
k = k * k * (3.0 - 2.0 * k);
vec3 blended = mix(vortexCenter + tumbled, treePos, k);
vec4 mvPosition = modelViewMatrix * vec4(blended, 1.0);
gl_Position = projectionMatrix * mvPosition;
`;

const RIBBON_DECL = /* glsl */ `
attribute vec4 aOrbit;
attribute float aPhase;
attribute vec3 aCenter;
uniform float uTime;
uniform float uAssemble;
uniform float uGather;
`;

const RIBBON_PROJECT = /* glsl */ `
float ang = aOrbit.x + uTime * aOrbit.w * (1.0 + uGather * 2.4);
float wave = 0.9 + 0.1 * sin(uTime * 0.7 + aPhase);
float gather = clamp(uGather, 0.0, 1.0);
float r = aOrbit.y * mix(1.0, 0.05, gather) * wave;
float lift = sin(uTime * 0.48 + aPhase) * 0.36 * (1.0 - gather);
vec3 vortexCenter = vec3(cos(ang) * r, aOrbit.z + lift, sin(ang) * r);
vec3 offset = position - aCenter;
float k = clamp(uAssemble, 0.0, 1.0);
k = k * k * (3.0 - 2.0 * k);
vec3 blended = mix(vortexCenter + offset, position, k);
vec4 mvPosition = modelViewMatrix * vec4(blended, 1.0);
gl_Position = projectionMatrix * mvPosition;
`;

function bindSwirl(shader: WebGLProgramParametersWithUniforms) {
  const uniforms = shader.uniforms;
  uniforms.uTime = swirlUniforms.uTime;
  uniforms.uAssemble = swirlUniforms.uAssemble;
  uniforms.uGather = swirlUniforms.uGather;
}

export function enableSwirl(material: Material, glow = 0) {
  const mat = material as MeshStandardMaterial;
  const token = `swirl-${glow.toFixed(2)}-${Math.random().toString(36).slice(2, 8)}`;
  mat.customProgramCacheKey = () => token;
  mat.onBeforeCompile = (shader) => {
    bindSwirl(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${INSTANCE_DECL}`)
      .replace('#include <project_vertex>', INSTANCE_PROJECT);
    if (glow > 0) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * ${glow.toFixed(3)};`,
      );
    }
  };
}

export function enableRibbon(material: Material) {
  const mat = material as MeshStandardMaterial;
  const token = `ribbon-${Math.random().toString(36).slice(2, 8)}`;
  mat.customProgramCacheKey = () => token;
  mat.onBeforeCompile = (shader) => {
    bindSwirl(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${RIBBON_DECL}`)
      .replace('#include <project_vertex>', RIBBON_PROJECT);
  };
}

export const lightVertex = /* glsl */ `
attribute vec3 aTree;
attribute vec4 aOrbit;
attribute float aPhase;
attribute float aSize;
attribute vec3 aColor;
uniform float uTime;
uniform float uAssemble;
uniform float uGather;
uniform float uPixel;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float gather = clamp(uGather, 0.0, 1.0);
  float ang = aOrbit.x + uTime * aOrbit.w * (1.0 + gather * 2.7);
  float wave = 0.84 + 0.16 * sin(uTime * 0.9 + aPhase);
  float r = aOrbit.y * mix(1.0, 0.04, gather) * wave;
  float lift = sin(uTime * 0.58 + aPhase * 1.4) * 0.55 * (1.0 - gather);
  float side = sin(uTime * 1.25 + aPhase + aOrbit.x) * 0.28 * (1.0 - gather);
  vec3 vortex = vec3(cos(ang) * r - sin(ang) * side, aOrbit.z + lift, sin(ang) * r + cos(ang) * side);
  float k = clamp(uAssemble, 0.0, 1.0);
  k = k * k * (3.0 - 2.0 * k);
  vec3 pos = mix(vortex, aTree, k);
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.62 + 0.38 * sin(uTime * (1.3 + fract(aPhase)) + aPhase * 2.0);
  gl_PointSize = aSize * uPixel * tw * mix(1.0, 0.45, gather) * (7.5 / max(1.0, -mv.z));
  vColor = aColor;
  vAlpha = tw;
}
`;

export const lightFragment = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 p = gl_PointCoord - vec2(0.5);
  float d = length(p);
  float core = smoothstep(0.5, 0.0, d);
  float a = pow(core, 1.35) * vAlpha;
  if (a < 0.02) discard;
  gl_FragColor = vec4(vColor * a, a);
}
`;

export const snowVertex = /* glsl */ `
attribute float aSpeed;
attribute float aSize;
attribute float aPhase;
uniform float uTime;
uniform float uPixel;
varying float vAlpha;
void main() {
  float span = 16.0;
  vec3 pos = position;
  pos.y = mod(position.y - uTime * aSpeed + span, span) - 5.2;
  pos.x += sin(uTime * 0.22 + aPhase) * 0.45;
  pos.z += cos(uTime * 0.18 + aPhase) * 0.2;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  vAlpha = 0.45 + 0.55 * fract(aPhase);
  gl_PointSize = aSize * uPixel * (6.5 / max(1.0, -mv.z));
}
`;

export const snowFragment = /* glsl */ `
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - vec2(0.5));
  float a = smoothstep(0.5, 0.1, d) * vAlpha;
  if (a < 0.03) discard;
  gl_FragColor = vec4(vec3(0.93, 0.96, 1.0), a);
}
`;

export const starVertex = /* glsl */ `
attribute float aSize;
attribute float aPhase;
uniform float uTime;
uniform float uPixel;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vAlpha = 0.35 + 0.65 * abs(sin(uTime * 0.7 + aPhase));
  gl_PointSize = aSize * uPixel * (0.55 + 0.45 * vAlpha);
}
`;

export const starFragment = /* glsl */ `
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - vec2(0.5));
  float a = smoothstep(0.5, 0.05, d) * vAlpha;
  if (a < 0.04) discard;
  gl_FragColor = vec4(vec3(0.95, 0.96, 1.0) * a, a);
}
`;

export const skyVertex = /* glsl */ `
varying vec3 vPos;
void main() {
  vPos = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const skyFragment = /* glsl */ `
varying vec3 vPos;
void main() {
  float h = normalize(vPos).y;
  vec3 top = vec3(0.012, 0.02, 0.06);
  vec3 mid = vec3(0.03, 0.055, 0.12);
  vec3 horizon = vec3(0.07, 0.1, 0.18);
  vec3 warm = vec3(0.1, 0.05, 0.07);
  vec3 col = mix(horizon, mid, smoothstep(-0.08, 0.28, h));
  col = mix(col, top, smoothstep(0.05, 0.7, h));
  col += warm * (1.0 - smoothstep(-0.05, 0.32, h)) * 0.28;
  gl_FragColor = vec4(col, 1.0);
}
`;

export const auroraVertex = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 p = position;
  p.z += sin(position.x * 0.42 + uTime * 0.35) * 0.85;
  p.x += sin(position.y * 0.35 + uTime * 0.22) * 0.35;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

export const auroraFragment = /* glsl */ `
uniform float uTime;
uniform vec3 uColorA;
uniform vec3 uColorB;
varying vec2 vUv;
void main() {
  float curtain = 0.5 + 0.5 * sin(vUv.x * 8.0 + uTime * 0.32);
  float fall = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.02, vUv.y);
  float edge = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.9, vUv.x);
  float streaks = pow(0.5 + 0.5 * sin(vUv.x * 36.0 + sin(vUv.y * 3.5 + uTime * 0.8) * 2.0 + uTime * 0.6), 3.2);
  float band = pow(0.5 + 0.5 * sin(vUv.x * 2.4 - vUv.y * 1.4 + uTime * 0.22), 1.6);
  vec3 col = mix(uColorA, uColorB, curtain);
  col += vec3(0.15, 0.55, 0.32) * streaks;
  float alpha = fall * edge * (0.04 + 0.22 * streaks) * (0.35 + 0.55 * band);
  gl_FragColor = vec4(col, alpha);
}
`;
