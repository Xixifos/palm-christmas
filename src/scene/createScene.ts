import {
  AdditiveBlending,
  AmbientLight,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  EquirectangularReflectionMapping,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NormalBlending,
  Object3D,
  PMREMGenerator,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Points,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Scene,
  ACESFilmicToneMapping,
  CanvasTexture,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  Group,
  ExtrudeGeometry,
  Shape,
  Euler,
  BackSide,
  TorusGeometry,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  auroraFragment,
  auroraVertex,
  enableRibbon,
  enableSwirl,
  lightFragment,
  lightVertex,
  skyFragment,
  skyVertex,
  snowFragment,
  snowVertex,
  starFragment,
  starVertex,
  swirlUniforms,
} from './shaders.ts';
import { createQualityLadder } from './quality.ts';
import { envCanvas, groundTexture, mountainTexture, softCircleTexture, wrapTexture } from './textures.ts';

export type TreeMode = 'tree' | 'vortex';

const Y0 = -3.02;
const TREE_H = 6.75;
const R0 = 2.72;
const R1 = 0.18;

function radiusAt(t: number) {
  const clamped = Math.min(1, Math.max(0, t));
  return R1 + (R0 - R1) * Math.pow(1 - clamped, 0.8);
}

function mulberry32(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Placed = {
  position: Vector3;
  quaternion: Quaternion;
  scale: Vector3;
  orbit: [number, number, number, number];
  phase: number;
};

function place(count: number, shell: number, rng: () => number, scaleOf: (yT: number, rng: () => number) => Vector3): Placed[] {
  const items: Placed[] = [];
  const euler = new Euler();
  const quaternion = new Quaternion();
  for (let i = 0; i < count; i++) {
    const yT = Math.pow((i + 0.4) / count, 0.68);
    const y = Y0 + yT * TREE_H + (rng() - 0.5) * 0.1;
    const radial = shell > 0 ? 0.8 + rng() * 0.28 : Math.pow(rng(), 0.5) * 0.98;
    const angle = i * 2.399963229728653 + rng() * 0.55;
    const radius = radiusAt(yT) * radial;
    const arm = Math.min(3, Math.floor((i / count) * 4));
    const along = ((i / count) * 4) % 1;
    const salt = rng();
    euler.set((rng() - 0.5) * 0.85, rng() * Math.PI * 2, (rng() - 0.5) * 0.7);
    quaternion.setFromEuler(euler);
    items.push({
      position: new Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius),
      quaternion: quaternion.clone(),
      scale: scaleOf(yT, rng),
      orbit: [
        (arm / 4) * Math.PI * 2 + along * Math.PI * 4.4 + salt * 0.2,
        1.7 + (arm % 2) * 1.15 + salt * 1.7,
        Math.sin(along * Math.PI * 2 + arm * 1.15) * 2.55 + (arm - 1.5) * 0.72,
        0.3 + arm * 0.045 + salt * 0.03,
      ],
      phase: along * 8.5 + arm * 1.7 + salt * 4,
    });
  }
  return items;
}

function fillInstances(mesh: InstancedMesh, items: Placed[], colorOf?: (index: number) => Color) {
  const dummy = new Object3D();
  const orbit = new Float32Array(items.length * 4);
  const phase = new Float32Array(items.length);
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    dummy.position.copy(item.position);
    dummy.quaternion.copy(item.quaternion);
    dummy.scale.copy(item.scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    orbit.set(item.orbit, i * 4);
    phase[i] = item.phase;
    if (colorOf) mesh.setColorAt(i, colorOf(i));
  }
  mesh.count = items.length;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.geometry.setAttribute('aOrbit', new InstancedBufferAttribute(orbit, 4));
  mesh.geometry.setAttribute('aPhase', new InstancedBufferAttribute(phase, 1));
  mesh.frustumCulled = false;
}

function starGeometry() {
  const shape = new Shape();
  const spikes = 5;
  for (let i = 0; i < spikes * 2; i++) {
    const radius = i % 2 === 0 ? 1 : 0.42;
    const angle = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: 1,
  });
  geometry.center();
  return geometry;
}

function bowGeometry() {
  const knot = new BoxGeometry(0.18, 0.16, 0.18);
  const loopA = halfTorus(0.28, 0.06, Math.PI);
  loopA.rotateZ(0.25);
  loopA.translate(-0.22, 0.12, 0);
  const loopB = halfTorus(0.28, 0.06, Math.PI);
  loopB.rotateZ(Math.PI - 0.25);
  loopB.translate(0.22, 0.12, 0);
  const tailA = new BoxGeometry(0.08, 0.34, 0.04);
  tailA.translate(-0.12, -0.22, 0);
  tailA.rotateZ(0.45);
  const tailB = new BoxGeometry(0.08, 0.32, 0.04);
  tailB.translate(0.13, -0.2, 0);
  tailB.rotateZ(-0.4);
  const merged = mergeGeometries([knot, loopA, loopB, tailA, tailB]);
  if (!merged) return knot;
  merged.computeVertexNormals();
  return merged;
}

function halfTorus(radius: number, tube: number, arc: number) {
  return new TorusGeometry(radius, tube, 8, 18, arc);
}

function candyGeometry() {
  const points: Vector3[] = [];
  for (let i = 0; i <= 28; i++) {
    const t = i / 28;
    if (t < 0.42) {
      const angle = (t / 0.42) * Math.PI;
      points.push(new Vector3(Math.cos(angle) * 0.22 - 0.22, 0.72 + Math.sin(angle) * 0.22, 0));
    } else {
      const u = (t - 0.42) / 0.58;
      points.push(new Vector3(-0.22, 0.72 - u * 0.95, 0));
    }
  }
  const geometry = new TubeGeometry(new CatmullRomCurve3(points), 40, 0.055, 7, false);
  const uv = geometry.attributes.uv;
  const colors = new Float32Array(uv.count * 3);
  for (let i = 0; i < uv.count; i++) {
    const stripe = Math.floor(uv.getX(i) * 12) % 2 === 0;
    colors[i * 3] = stripe ? 0.78 : 0.96;
    colors[i * 3 + 1] = stripe ? 0.08 : 0.96;
    colors[i * 3 + 2] = stripe ? 0.12 : 0.98;
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  return geometry;
}

function chooseRatio() {
  const dpr = window.devicePixelRatio || 1;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  return Math.min(dpr, coarse ? 1.15 : 1.35);
}

export function createScene(host: HTMLElement) {
  const packed = Math.min(window.innerWidth, window.innerHeight) >= 760;
  const rng = mulberry32(20261225);
  const renderer = new WebGLRenderer({
    antialias: false,
    alpha: false,
    depth: true,
    stencil: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.setClearColor(0x07101c, 1);
  host.appendChild(renderer.domElement);

  const envTexture = new CanvasTexture(envCanvas());
  envTexture.mapping = EquirectangularReflectionMapping;
  envTexture.colorSpace = SRGBColorSpace;
  const pmrem = new PMREMGenerator(renderer);
  const envMap = pmrem.fromEquirectangular(envTexture).texture;
  pmrem.dispose();
  envTexture.dispose();

  const scene = new Scene();
  scene.environment = envMap;
  scene.environmentIntensity = 0.62;
  const camera = new PerspectiveCamera(39, 1, 0.1, 120);
  let baseY = 0.32;
  let baseZ = 13.6;
  let mode: TreeMode = 'tree';
  let assemble = 1;
  let gather = 0;
  let time = 0;
  // Sprite size at render scale 1. The old pixel-ratio cap lived here; the scene
  // buffer itself was never multiplied by it (the composer stayed at ratio 1).
  const pointBase = chooseRatio();
  const ladder = createQualityLadder();
  let renderScale = 1;

  const sky = new Mesh(
    new SphereGeometry(46, 28, 18),
    new ShaderMaterial({
      side: BackSide,
      depthWrite: true,
      uniforms: {},
      vertexShader: skyVertex,
      fragmentShader: skyFragment,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);

  const farMount = new Mesh(
    new PlaneGeometry(40, 13),
    new MeshBasicMaterial({ map: mountainTexture('#15233f', '#d5e2f2'), transparent: true }),
  );
  farMount.position.set(0, -2.15, -18);
  const nearMount = new Mesh(
    new PlaneGeometry(34, 11),
    new MeshBasicMaterial({ map: mountainTexture('#1a2744', '#e7eef6'), transparent: true }),
  );
  nearMount.position.set(0, -2.55, -12);
  scene.add(farMount, nearMount);

  const auroraColors: [number, number, number, number][] = [
    [0x39e58a, 0xb8ffd8, 0, 18],
    [0x7dffc4, 0x49b7ff, 0.45, 15],
    [0x1f8f62, 0xd9ffe8, -0.4, 16],
  ];
  for (const [a, b, rot, width] of auroraColors) {
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uTime: swirlUniforms.uTime,
        uColorA: { value: new Color(a) },
        uColorB: { value: new Color(b) },
      },
      vertexShader: auroraVertex,
      fragmentShader: auroraFragment,
    });
    const curtain = new Mesh(new PlaneGeometry(width, 8.5, 28, 6), material);
    curtain.position.set(Math.sin(rot) * 1.4, 2.15, -7.2);
    curtain.rotation.y = rot;
    curtain.renderOrder = 1;
    scene.add(curtain);
  }

  const stars = new BufferGeometry();
  const starCount = packed ? 420 : 220;
  const starPos = new Float32Array(starCount * 3);
  const starSize = new Float32Array(starCount);
  const starPhase = new Float32Array(starCount);
  for (let i = 0; i < starCount; i++) {
    const theta = rng() * Math.PI * 0.72;
    const phi = rng() * Math.PI * 2;
    const radius = 38;
    starPos[i * 3] = Math.sin(theta) * Math.cos(phi) * radius;
    starPos[i * 3 + 1] = Math.cos(theta) * 22 + 2;
    starPos[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * radius - 8;
    starSize[i] = rng() > 0.92 ? 3.4 : 1.3 + rng() * 1.4;
    starPhase[i] = rng() * 20;
  }
  stars.setAttribute('position', new BufferAttribute(starPos, 3));
  stars.setAttribute('aSize', new BufferAttribute(starSize, 1));
  stars.setAttribute('aPhase', new BufferAttribute(starPhase, 1));
  const starField = new Points(
    stars,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uTime: swirlUniforms.uTime, uPixel: { value: pointBase } },
      vertexShader: starVertex,
      fragmentShader: starFragment,
    }),
  );
  scene.add(starField);

  const glowTex = softCircleTexture();
  const moon = new Sprite(
    new SpriteMaterial({
      map: glowTex,
      color: 0xfff4d2,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
  );
  moon.position.set(6.2, 4.6, -16);
  moon.scale.set(1.7, 1.7, 1);
  scene.add(moon);

  const ground = new Mesh(
    new CircleGeometry(16, 48),
    new MeshBasicMaterial({ map: groundTexture(), transparent: true, depthWrite: false }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -3.62;
  scene.add(ground);

  const mound = new Mesh(
    new SphereGeometry(3.6, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2),
    new MeshStandardMaterial({ color: 0xc5d2e0, roughness: 0.96, metalness: 0 }),
  );
  mound.scale.set(1.15, 0.22, 1.05);
  mound.position.y = -3.72;
  scene.add(mound);

  const trunkMat = new MeshStandardMaterial({ color: 0x4a2e1c, roughness: 0.86, metalness: 0.02, transparent: true });
  const trunk = new Mesh(new CylinderGeometry(0.22, 0.34, 1.05, 12), trunkMat);
  trunk.position.y = -3.45;
  scene.add(trunk);

  scene.add(new AmbientLight(0x8ea4d4, 0.42));
  scene.add(new HemisphereLight(0xb7c9ff, 0x2a140e, 0.72));
  const moonLight = new DirectionalLight(0xd5e2ff, 1.25);
  moonLight.position.set(-7, 11, 8);
  scene.add(moonLight);
  const warm = new DirectionalLight(0xffc48a, 0.85);
  warm.position.set(5, 4.2, 9);
  scene.add(warm);

  const swirl = new Group();
  scene.add(swirl);
  const gold = new PointLight(0xffc56a, 14, 14, 2);
  gold.position.set(0, 0.4, 1.2);
  swirl.add(gold);
  const mint = new PointLight(0x86ffc0, 12, 18, 2);
  mint.position.set(-2.4, 2.6, -1.6);
  scene.add(mint);
  const rose = new PointLight(0xff6f93, 8, 12, 2);
  rose.position.set(2.4, -0.2, 2.4);
  scene.add(rose);

  const giftPerWrap = packed ? 42 : 24;
  const giftGroups: Array<{ mesh: InstancedMesh; items: Placed[] }> = [];
  for (let pattern = 0; pattern < 6; pattern++) {
    const items = place(giftPerWrap, 0, rng, (yT, next) => {
      const kind = next();
      const shrink = (1.14 - yT * 0.58) * (0.84 + next() * 0.38);
      if (kind < 0.34) return new Vector3(0.52, 0.3, 0.4).multiplyScalar(shrink);
      if (kind < 0.67) return new Vector3(0.38, 0.38, 0.38).multiplyScalar(shrink);
      return new Vector3(0.32, 0.5, 0.32).multiplyScalar(shrink);
    });
    const material = new MeshStandardMaterial({
      map: wrapTexture(pattern),
      roughness: 0.58,
      metalness: 0.08,
    });
    enableSwirl(material, 0.04);
    const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), material, items.length);
    fillInstances(mesh, items);
    swirl.add(mesh);
    giftGroups.push({ mesh, items });
  }

  const ornamentColors = [0xc81e3a, 0xf0c14b, 0x1fa86a, 0x3d74ff, 0xf2f6fb, 0xe25b9a, 0xffe1a8, 0x8d4bdb];
  const ornaments = place(packed ? 128 : 76, 1, rng, (yT, next) => {
    const size = (0.12 + next() * 0.16) * (1.12 - yT * 0.4);
    return new Vector3(size, size, size);
  });
  const ornamentMat = new MeshStandardMaterial({ metalness: 0.92, roughness: 0.16, color: 0xffffff });
  enableSwirl(ornamentMat, 0.12);
  const ornamentMesh = new InstancedMesh(new SphereGeometry(1, 20, 14), ornamentMat, ornaments.length);
  fillInstances(ornamentMesh, ornaments, (index) => new Color(ornamentColors[index % ornamentColors.length]));
  swirl.add(ornamentMesh);

  const gems = place(packed ? 28 : 16, 1, rng, (yT, next) => {
    const size = (0.08 + next() * 0.07) * (1.05 - yT * 0.3);
    return new Vector3(size, size * 1.25, size);
  });
  const gemMat = new MeshStandardMaterial({ metalness: 0.86, roughness: 0.08, color: 0xffffff });
  enableSwirl(gemMat, 0.35);
  const gemMesh = new InstancedMesh(new IcosahedronGeometry(1, 0), gemMat, gems.length);
  const gemColors = [0xfff6d0, 0x9fd0ff, 0xff8fb4, 0xd7b0ff, 0xb8ffd2];
  fillInstances(gemMesh, gems, (index) => new Color(gemColors[index % gemColors.length]));
  swirl.add(gemMesh);

  const starItems = place(packed ? 36 : 22, 1, rng, (yT, next) => {
    const size = (0.07 + next() * 0.07) * (1.05 - yT * 0.25);
    return new Vector3(size, size, size * 0.7);
  });
  starItems.push({
    position: new Vector3(0, Y0 + TREE_H + 0.18, 0),
    quaternion: new Quaternion(),
    scale: new Vector3(0.42, 0.42, 0.16),
    orbit: [0.2, 1.35, 3.15, 0.34],
    phase: 0.4,
  });
  const starMat = new MeshStandardMaterial({
    color: 0xffe7a8,
    emissive: 0xffb12a,
    emissiveIntensity: 0.85,
    metalness: 0.55,
    roughness: 0.28,
  });
  enableSwirl(starMat, 0);
  const starMesh = new InstancedMesh(starGeometry(), starMat, starItems.length);
  fillInstances(starMesh, starItems, (index) => new Color().setHSL(0.12, 0.75, index === starItems.length - 1 ? 0.72 : 0.55 + (index % 5) * 0.03));
  swirl.add(starMesh);

  const halo = new Sprite(
    new SpriteMaterial({
      map: glowTex,
      color: 0xffd78a,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
  );
  halo.position.set(0, Y0 + TREE_H + 0.2, 0.2);
  halo.scale.set(1.15, 1.15, 1);
  swirl.add(halo);

  const bows = place(packed ? 16 : 10, 1, rng, () => new Vector3(0.7, 0.7, 0.7));
  const bowMat = new MeshStandardMaterial({ color: 0xf0c14d, metalness: 0.72, roughness: 0.28, emissive: 0x6a4a12, emissiveIntensity: 0.25 });
  enableSwirl(bowMat, 0.12);
  const bowMesh = new InstancedMesh(bowGeometry(), bowMat, bows.length);
  fillInstances(bowMesh, bows);
  swirl.add(bowMesh);

  const canes = place(packed ? 14 : 8, 1, rng, () => new Vector3(0.95, 0.95, 0.95));
  for (const cane of canes) {
    const yaw = Math.atan2(cane.position.x, cane.position.z);
    cane.quaternion.setFromEuler(new Euler(0.7, yaw, (rng() - 0.5) * 0.4));
    cane.position.multiply(new Vector3(1.04, 1, 1.04));
  }
  const caneMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.08 });
  enableSwirl(caneMat, 0);
  const caneMesh = new InstancedMesh(candyGeometry(), caneMat, canes.length);
  fillInstances(caneMesh, canes);
  swirl.add(caneMesh);

  const ribbonSpecs = [
    { color: 0xd01232, emissive: 0x5a0a16, phase: 0.2, turns: 2.15, radial: 0.96, thick: 0.05, speed: 0.3, arm: 0 },
    { color: 0xf0c14d, emissive: 0x6a4c10, phase: 1.7, turns: 2.6, radial: 0.8, thick: 0.045, speed: 0.36, arm: 1 },
    { color: 0x9d0f2c, emissive: 0x3a0610, phase: 3.3, turns: 1.8, radial: 1.02, thick: 0.042, speed: 0.27, arm: 2 },
    { color: 0xffe3a0, emissive: 0x8a6420, phase: 4.6, turns: 3.05, radial: 0.72, thick: 0.04, speed: 0.33, arm: 3 },
  ];
  for (const spec of ribbonSpecs) {
    const pts: Vector3[] = [];
    const steps = 96;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const angle = spec.phase + t * spec.turns * Math.PI * 2;
      const y = Y0 + t * TREE_H;
      const radius = radiusAt(t) * spec.radial;
      pts.push(new Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius));
    }
    const path = new CatmullRomCurve3(pts);
    const tubular = 150;
    const radialSeg = 5;
    const geometry = new TubeGeometry(path, tubular, spec.thick, radialSeg, false);
    const center = new Float32Array((tubular + 1) * (radialSeg + 1) * 3);
    const orbit = new Float32Array((tubular + 1) * (radialSeg + 1) * 4);
    const phase = new Float32Array((tubular + 1) * (radialSeg + 1));
    const point = new Vector3();
    let vertex = 0;
    for (let i = 0; i <= tubular; i++) {
      path.getPointAt(i / tubular, point);
      const along = i / tubular;
      for (let j = 0; j <= radialSeg; j++) {
        center[vertex * 3] = point.x;
        center[vertex * 3 + 1] = point.y;
        center[vertex * 3 + 2] = point.z;
        orbit[vertex * 4] = spec.phase + along * Math.PI * 3.6;
        orbit[vertex * 4 + 1] = 2.05 + spec.arm * 0.42 + Math.sin(along * 6.2) * 0.45;
        orbit[vertex * 4 + 2] = Math.sin(along * Math.PI * 2 + spec.arm) * 2.15 + (spec.arm - 1.5) * 0.7;
        orbit[vertex * 4 + 3] = spec.speed;
        phase[vertex] = spec.phase + along * 5;
        vertex += 1;
      }
    }
    geometry.setAttribute('aCenter', new BufferAttribute(center, 3));
    geometry.setAttribute('aOrbit', new BufferAttribute(orbit, 4));
    geometry.setAttribute('aPhase', new BufferAttribute(phase, 1));
    const material = new MeshStandardMaterial({
      color: spec.color,
      emissive: spec.emissive,
      emissiveIntensity: 0.4,
      roughness: 0.34,
      metalness: 0.48,
    });
    enableRibbon(material);
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    swirl.add(mesh);
  }

  const lightCount = packed ? 1650 : 880;
  const lightGeo = new BufferGeometry();
  const treeAttr = new Float32Array(lightCount * 3);
  const orbitAttr = new Float32Array(lightCount * 4);
  const phaseAttr = new Float32Array(lightCount);
  const sizeAttr = new Float32Array(lightCount);
  const colorAttr = new Float32Array(lightCount * 3);
  const palette = [
    [1.15, 0.22, 0.28],
    [0.28, 1.05, 0.48],
    [1.15, 0.86, 0.28],
    [0.32, 0.55, 1.25],
    [1.05, 0.32, 0.78],
  ];
  for (let i = 0; i < lightCount; i++) {
    const yT = Math.pow(rng() * 0.96 + 0.02, 0.72);
    const y = Y0 + yT * TREE_H;
    const arm = i % 4;
    const along = ((i % Math.ceil(lightCount / 4)) / Math.ceil(lightCount / 4));
    const angle = arm * 1.2 + i * 2.399963 + rng();
    const radial = 0.45 + rng() * 0.7;
    const radius = radiusAt(yT) * radial;
    treeAttr[i * 3] = Math.cos(angle) * radius;
    treeAttr[i * 3 + 1] = y;
    treeAttr[i * 3 + 2] = Math.sin(angle) * radius;
    const salt = rng();
    orbitAttr[i * 4] = (arm / 4) * Math.PI * 2 + along * Math.PI * 5.1;
    orbitAttr[i * 4 + 1] = 1.35 + (i % 6) * 0.42 + salt * 1.15;
    orbitAttr[i * 4 + 2] = Math.sin(along * Math.PI * 2 + arm) * 2.7 + (arm - 1.5) * 0.65;
    orbitAttr[i * 4 + 3] = 0.32 + arm * 0.04 + salt * 0.025;
    phaseAttr[i] = along * 10 + arm + salt * 5;
    const band = i % 12;
    sizeAttr[i] = band === 0 ? 26 + rng() * 12 : band < 3 ? 16 + rng() * 8 : 8 + rng() * 6;
    const color = palette[(arm + (i % 3)) % palette.length];
    colorAttr[i * 3] = color[0];
    colorAttr[i * 3 + 1] = color[1];
    colorAttr[i * 3 + 2] = color[2];
  }
  lightGeo.setAttribute('position', new BufferAttribute(treeAttr.slice(), 3));
  lightGeo.setAttribute('aTree', new BufferAttribute(treeAttr, 3));
  lightGeo.setAttribute('aOrbit', new BufferAttribute(orbitAttr, 4));
  lightGeo.setAttribute('aPhase', new BufferAttribute(phaseAttr, 1));
  lightGeo.setAttribute('aSize', new BufferAttribute(sizeAttr, 1));
  lightGeo.setAttribute('aColor', new BufferAttribute(colorAttr, 3));
  const lightUniforms = {
    uTime: swirlUniforms.uTime,
    uAssemble: swirlUniforms.uAssemble,
    uGather: swirlUniforms.uGather,
    uPixel: { value: pointBase },
  };
  const lights = new Points(
    lightGeo,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: lightUniforms,
      vertexShader: lightVertex,
      fragmentShader: lightFragment,
    }),
  );
  lights.frustumCulled = false;
  lights.renderOrder = 3;
  swirl.add(lights);

  const snowCount = packed ? 640 : 340;
  const snowGeo = new BufferGeometry();
  const snowPos = new Float32Array(snowCount * 3);
  const snowSpeed = new Float32Array(snowCount);
  const snowSize = new Float32Array(snowCount);
  const snowPhase = new Float32Array(snowCount);
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = (rng() - 0.5) * 22;
    snowPos[i * 3 + 1] = rng() * 16 - 5;
    snowPos[i * 3 + 2] = (rng() - 0.5) * 14;
    snowSpeed[i] = 0.55 + rng() * 1.3;
    snowSize[i] = 5 + rng() * 12;
    snowPhase[i] = rng() * 30;
  }
  snowGeo.setAttribute('position', new BufferAttribute(snowPos, 3));
  snowGeo.setAttribute('aSpeed', new BufferAttribute(snowSpeed, 1));
  snowGeo.setAttribute('aSize', new BufferAttribute(snowSize, 1));
  snowGeo.setAttribute('aPhase', new BufferAttribute(snowPhase, 1));
  const snowUniforms = { uTime: swirlUniforms.uTime, uPixel: { value: pointBase } };
  const snow = new Points(
    snowGeo,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: NormalBlending,
      uniforms: snowUniforms,
      vertexShader: snowVertex,
      fragmentShader: snowFragment,
    }),
  );
  snow.frustumCulled = false;
  snow.renderOrder = 4;
  scene.add(snow);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const baseBloom = packed ? 0.28 : 0.2;
  const bloom = new UnrealBloomPass(new Vector2(1, 1), baseBloom, 0.36, 0.86);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // --- Pinch reveal: pick a real gift in the pile and report where it is on screen. ---
  const flightTmp = new Vector3();
  const flightDummy = new Object3D();
  let lifted: { group: number; index: number } | null = null;
  let lastLift = '';

  /** CPU copy of the swirl vertex shader for an instance centre (local position = 0). */
  function giftWorld(item: Placed, out: Vector3) {
    const ang = item.orbit[0] + time * item.orbit[3] * (1 + gather * 2.7);
    const wave = 0.86 + 0.14 * Math.sin(time * 0.82 + item.phase);
    const g = Math.min(1, Math.max(0, gather));
    const r = item.orbit[1] * (1 + (0.045 - 1) * g) * wave;
    const lift = Math.sin(time * 0.52 + item.phase * 1.3) * 0.48 * (1 - g);
    const side = Math.sin(time * 1.15 + item.phase) * 0.22 * (1 - g);
    const vx = Math.cos(ang) * r - Math.sin(ang) * side;
    const vy = item.orbit[2] + lift;
    const vz = Math.sin(ang) * r + Math.cos(ang) * side;
    let k = Math.min(1, Math.max(0, assemble));
    k = k * k * (3 - 2 * k);
    out.set(vx + (item.position.x - vx) * k, vy + (item.position.y - vy) * k, vz + (item.position.z - vz) * k);
    return out.applyMatrix4(swirl.matrixWorld);
  }

  function setInstance(group: number, index: number, hidden: boolean) {
    const { mesh, items } = giftGroups[group];
    const item = items[index];
    flightDummy.position.copy(item.position);
    flightDummy.quaternion.copy(item.quaternion);
    if (hidden) flightDummy.scale.setScalar(0);
    else flightDummy.scale.copy(item.scale);
    flightDummy.updateMatrix();
    mesh.setMatrixAt(index, flightDummy.matrix);
    mesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * Choose a clearly visible gift (front of the tree, big on screen, inside the
   * viewport), hide it from the pile and return its screen position in CSS px.
   */
  function liftGift() {
    landGift();
    swirl.updateMatrixWorld(true);
    camera.updateMatrixWorld();
    const rect = renderer.domElement.getBoundingClientRect();
    const focal = rect.height / 2 / Math.tan((camera.fov * Math.PI) / 360);
    const candidates: Array<{ group: number; index: number; x: number; y: number; size: number; score: number }> = [];
    for (let group = 0; group < giftGroups.length; group++) {
      const items = giftGroups[group].items;
      for (let index = 0; index < items.length; index++) {
        const item = items[index];
        giftWorld(item, flightTmp);
        const dist = flightTmp.distanceTo(camera.position);
        flightTmp.project(camera);
        if (flightTmp.z > 1) continue;
        const x = rect.left + (flightTmp.x * 0.5 + 0.5) * rect.width;
        const y = rect.top + (-flightTmp.y * 0.5 + 0.5) * rect.height;
        if (x < rect.left + rect.width * 0.1 || x > rect.right - rect.width * 0.1) continue;
        if (y < rect.top + rect.height * 0.14 || y > rect.bottom - rect.height * 0.12) continue;
        const size = (Math.max(item.scale.x, item.scale.y, item.scale.z) * focal) / dist;
        // Bigger on screen and nearer the camera wins; outer shell beats the core.
        const score = size / Math.max(1, dist - (camera.position.z - 3)) + size * 0.02;
        candidates.push({ group, index, x, y, size, score });
      }
    }
    if (!candidates.length) return null;
    candidates.sort((a, b) => b.score - a.score);
    const top = candidates.slice(0, 6).filter((c) => `${c.group}:${c.index}` !== lastLift);
    const pick = top[Math.floor(Math.random() * top.length)] ?? candidates[0];
    lastLift = `${pick.group}:${pick.index}`;
    lifted = { group: pick.group, index: pick.index };
    setInstance(pick.group, pick.index, true);
    return { x: pick.x, y: pick.y, size: pick.size };
  }

  /** Put the lifted gift back into the pile. */
  function landGift() {
    if (!lifted) return;
    setInstance(lifted.group, lifted.index, false);
    lifted = null;
  }

  function resize(width: number, height: number) {
    const portrait = height > width * 1.02;
    camera.fov = portrait ? 56 : 39;
    baseZ = portrait ? 16.6 : 13.55;
    baseY = portrait ? 0.02 : 0.34;
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    const profile = ladder.profile();
    const longSide = Math.max(width, height, 1);
    // On a small viewport, half scale would be a postage stamp. Large viewports can shrink.
    renderScale = Math.max(profile.renderScale, Math.min(1, 480 / longSide));
    renderer.setPixelRatio(renderScale);
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    // setPixelRatio stores the ratio; setSize applies it to this CSS size.
    // The constructor captured ratio 1, so skipping setPixelRatio left the
    // scene and bloom buffers stuck at CSS pixels while the canvas grew.
    composer.setPixelRatio(renderScale);
    composer.setSize(width, height);
    const bloomScale = profile.bloomScale;
    if (bloomScale > 0 && bloomScale < 1) {
      bloom.setSize(
        Math.max(2, Math.round(width * renderScale * bloomScale)),
        Math.max(2, Math.round(height * renderScale * bloomScale)),
      );
    }
    const sprite = pointBase * renderScale;
    lightUniforms.uPixel.value = sprite;
    snowUniforms.uPixel.value = sprite;
    (starField.material as ShaderMaterial).uniforms.uPixel.value = sprite;
  }

  function applyTier() {
    const profile = ladder.profile();
    bloom.strength = baseBloom * profile.bloomGain;
    bloom.enabled = profile.bloomScale > 0;
    lights.geometry.setDrawRange(0, Math.max(1, Math.round(lightCount * profile.particleScale)));
    snow.geometry.setDrawRange(0, Math.max(1, Math.round(snowCount * profile.particleScale)));
    stars.setDrawRange(0, Math.max(1, Math.round(starCount * profile.particleScale)));
    resize(window.innerWidth, window.innerHeight);
  }

  function observe(frameMs: number) {
    if (ladder.observe(frameMs)) applyTier();
  }

  function stats() {
    const profile = ladder.profile();
    return {
      tier: profile.tier,
      renderScale,
      bloom: bloom.enabled,
      particles: profile.particleScale,
    };
  }

  function damp(current: number, target: number, lambda: number, dt: number) {
    return current + (target - current) * (1 - Math.exp(-lambda * dt));
  }

  function tick(dt: number) {
    time += dt;
    if (mode === 'vortex') {
      gather = damp(gather, 0, 6.5, dt);
      assemble = damp(assemble, 0, 2.15, dt);
    } else if (assemble < 0.985) {
      if (gather < 0.74 && assemble < 0.22) gather = damp(gather, 1, 3.5, dt);
      else {
        assemble = damp(assemble, 1, 7.2, dt);
        if (assemble > 0.9) gather = damp(gather, 0, 4.5, dt);
      }
    } else {
      assemble = damp(assemble, 1, 6, dt);
      gather = damp(gather, 0, 4.5, dt);
    }
    swirlUniforms.uTime.value = time;
    swirlUniforms.uAssemble.value = assemble;
    swirlUniforms.uGather.value = gather;
    swirl.rotation.y = Math.sin(time * 0.32) * 0.055 * assemble;
    swirl.rotation.z = Math.sin(time * 0.2) * 0.012 * assemble;
    trunkMat.opacity = 0.25 + 0.75 * assemble;
    const haloMat = halo.material as SpriteMaterial;
    haloMat.opacity = assemble * (0.55 + 0.25 * Math.sin(time * 2.6));
    halo.scale.setScalar(1.35 + Math.sin(time * 2.1) * 0.12);
    gold.intensity = 12 + Math.sin(time * 2.3) * 2;
    camera.position.set(Math.sin(time * 0.15) * 0.28, baseY + Math.sin(time * 0.11) * 0.05, baseZ);
    camera.lookAt(0, 0.18, 0);
    composer.render();
  }

  resize(window.innerWidth, window.innerHeight);

  return {
    canvas: renderer.domElement,
    resize,
    tick,
    observe,
    stats,
    getMode: () => mode,
    liftGift,
    landGift,
    setMode(next: TreeMode) {
      mode = next;
    },
  };
}
