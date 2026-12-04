import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { BoardArenaId } from '../../data/boardArenas';

interface ThreeBoardCanvasProps {
  arenaId: BoardArenaId;
  /** Fired right after the scene, PMREM env, baked shadow map, and first frame are rendered */
  onReady?: () => void;
}

interface ShaderTimeUniform {
  uTime: { value: number };
}

interface AnimatedFlame {
  group: THREE.Group;
  uniforms: ShaderTimeUniform;
  light?: THREE.PointLight;
  baseLightIntensity: number;
  phase: number;
}

interface ParticleSystemHandle {
  points: THREE.Points;
  velocities: Float32Array;
  bounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
  mode: 'RISE' | 'RAIN' | 'SAND' | 'PETAL' | 'FLOAT';
}

interface BobberHandle {
  obj: THREE.Object3D;
  baseY: number;
  ampY: number;
  speed: number;
  phase: number;
  spinY?: number;
}

interface SwayerHandle {
  obj: THREE.Object3D;
  ampZ: number;
  speed: number;
  phase: number;
}

interface SceneHandles {
  root: THREE.Group;
  flames: AnimatedFlame[];
  shaderUniforms: ShaderTimeUniform[];
  particles: ParticleSystemHandle[];
  spinners: { obj: THREE.Object3D; speed: number; axis?: 'x' | 'y' | 'z'; stutter?: boolean }[];
  pulsers: {
    mat: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
    base: number;
    amp: number;
    speed: number;
    phase: number;
  }[];
  bobbers: BobberHandle[];
  swayers: SwayerHandle[];
  textures: THREE.Texture[];
}

function createEmptyHandles(): SceneHandles {
  return {
    root: new THREE.Group(),
    flames: [],
    shaderUniforms: [],
    particles: [],
    spinners: [],
    pulsers: [],
    bobbers: [],
    swayers: [],
    textures: [],
  };
}

// ============================================================================
// GLSL SHADERS (Procedural fBm Fire, Wet Puddle Ripples, Arcane Floor Aura, Volumetric Mist)
// ============================================================================
const FIRE_VERT = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uPhase;
  void main() {
    vUv = uv;
    vec3 pos = position;
    float sway = sin(uTime * 5.2 + uPhase + pos.y * 2.6) * 0.14 * uv.y;
    float gust = cos(uTime * 8.4 + uPhase * 1.7 + pos.y * 4.0) * 0.06 * uv.y;
    pos.x += sway + gust;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const FIRE_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uPhase;
  uniform vec3 uOuterColor;
  uniform vec3 uMidColor;
  uniform vec3 uCoreColor;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.54;
    for (int i = 0; i < 3; i++) {
      v += a * noise(p);
      p *= 2.05;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = vUv;
    float t = uTime * 2.8 + uPhase;
    // Narrow teardrop flame silhouette
    float centeredX = (uv.x - 0.5) * 2.0;
    float widthAtY = mix(0.92, 0.06, pow(uv.y, 0.85));
    float turb = fbm(vec2(uv.x * 3.4 + sin(t * 0.5) * 0.4, uv.y * 4.2 - t)) * 0.65;
    float dist = abs(centeredX) / max(0.05, widthAtY);
    float shape = 1.0 - smoothstep(0.18, 1.05, dist + (uv.y * 0.45) - turb * 0.72);
    shape *= smoothstep(0.0, 0.14, uv.y) * smoothstep(1.0, 0.68, uv.y);

    if (shape < 0.02) discard;

    float coreMask = smoothstep(0.55, 0.92, shape) * (1.0 - uv.y * 0.65);
    float midMask = smoothstep(0.22, 0.65, shape);
    vec3 col = mix(uOuterColor, uMidColor, midMask);
    col = mix(col, uCoreColor, coreMask);
    gl_FragColor = vec4(col * (1.15 + coreMask * 0.55), shape * 0.92);
  }
`;

const PUDDLE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const PUDDLE_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uPhase;
  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float d = length(p);
    if (d > 1.0) discard;
    float edge = 1.0 - smoothstep(0.65, 1.0, d);

    // 3 overlapping raindrop ripples
    float rip = 0.0;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      vec2 center = vec2(sin(fi * 2.3 + uPhase) * 0.35, cos(fi * 3.1 + uPhase) * 0.35);
      float cycle = fract(uTime * 0.65 + fi * 0.33 + uPhase * 0.2);
      float rd = length(p - center);
      float ring = smoothstep(0.045, 0.0, abs(rd - cycle * 0.85)) * (1.0 - cycle);
      rip += ring;
    }

    vec3 baseCol = mix(vec3(0.06, 0.12, 0.22), vec3(0.16, 0.24, 0.38), 1.0 - d * 0.7);
    // Warm amber gas-lamp reflection shimmer
    float shimmer = 0.5 + 0.5 * sin(uTime * 3.2 + p.x * 6.0 + p.y * 4.0);
    vec3 col = baseCol + vec3(0.35, 0.55, 0.85) * rip * 0.7 + vec3(0.45, 0.3, 0.12) * shimmer * 0.15;
    gl_FragColor = vec4(col, edge * (0.62 + rip * 0.35));
  }
`;

const AURA_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const AURA_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uStutter;
  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    float t = uTime;
    if (uStutter > 0.5 && mod(uTime, 9.0) > 7.4) {
      t = floor(uTime / 9.0) * 9.0 + 7.4;
    }

    float angle = atan(p.y, p.x);
    float ticks = smoothstep(0.65, 0.95, abs(sin(angle * 12.0 + t * 0.45)));
    float ring1 = smoothstep(0.035, 0.0, abs(r - 0.86));
    float ring2 = smoothstep(0.025, 0.0, abs(r - 0.62)) * (0.45 + 0.55 * ticks);
    float pulse = smoothstep(0.06, 0.0, abs(r - fract(t * 0.24))) * (1.0 - fract(t * 0.24));
    float glow = (ring1 * 0.8 + ring2 * 0.65 + pulse * 0.75) * smoothstep(1.0, 0.72, r);
    vec3 col = mix(uColorA, uColorB, 0.5 + 0.5 * sin(angle * 2.0 - t));
    gl_FragColor = vec4(col * 1.2, glow * 0.48);
  }
`;

const MIST_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const MIST_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform vec2 uDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.54;
    for (int i = 0; i < 3; i++) {
      v += a * noise(p);
      p *= 2.02;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 edgeFade = smoothstep(0.0, 0.25, vUv) * smoothstep(1.0, 0.75, vUv);
    float mask = edgeFade.x * edgeFade.y;
    float n = fbm(vUv * 4.0 + uDir * uTime * 0.22);
    float alpha = smoothstep(0.32, 0.78, n) * mask * uOpacity;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

const LAVA_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const LAVA_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.54;
    for (int i = 0; i < 3; i++) {
      v += a * noise(p);
      p *= 2.08;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = vUv * 5.2;
    float t = uTime * 0.28;
    float warp = fbm(uv + vec2(t, -t * 0.6));
    float magma = fbm(uv * 1.35 + vec2(warp * 1.4 - t * 0.5, warp * 1.1 + t * 0.35));
    // Dark cooled basalt crust with glowing incandescent lava fissures
    float heat = smoothstep(0.36, 0.74, magma);
    float hotCore = smoothstep(0.64, 0.86, magma);
    vec3 crust = vec3(0.08, 0.04, 0.04);
    vec3 redMagma = vec3(0.88, 0.16, 0.02);
    vec3 brightLava = vec3(1.0, 0.72, 0.14);
    vec3 col = mix(crust, redMagma, heat);
    col = mix(col, brightLava, hotCore);
    float pulse = 0.92 + 0.08 * sin(uTime * 2.4 + magma * 6.0);
    gl_FragColor = vec4(col * pulse, 1.0);
  }
`;

// ============================================================================
// TEXTURE & SPRITE HELPERS (PBR Bump + Soft Particle Sprites + PMREM Env)
// ============================================================================
function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1,
  isColor = true,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSpriteTexture(kind: 'ORB' | 'RAIN' | 'PETAL'): THREE.CanvasTexture {
  return makeCanvasTexture(
    64,
    64,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      if (kind === 'ORB') {
        const grad = ctx.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2);
        grad.addColorStop(0, 'rgba(255,255,255,1)');
        grad.addColorStop(0.35, 'rgba(255,255,255,0.75)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      } else if (kind === 'RAIN') {
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.rotate(-0.18);
        const grad = ctx.createLinearGradient(0, -28, 0, 28);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.5, 'rgba(255,255,255,0.95)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(-3, -28, 6, 56);
        ctx.restore();
      } else {
        // Curved Sakura Petal
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.rotate(0.4);
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.beginPath();
        ctx.moveTo(0, -20);
        ctx.bezierCurveTo(18, -14, 16, 14, 0, 22);
        ctx.bezierCurveTo(-16, 14, -18, -14, 0, -20);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    },
    1,
    1,
    true,
  );
}

function buildStudioEnvironment(renderer: THREE.WebGLRenderer, tintHex: number): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(tintHex).multiplyScalar(0.18);

  const warmPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 8),
    new THREE.MeshBasicMaterial({ color: tintHex, side: THREE.DoubleSide }),
  );
  warmPanel.position.set(0, 8, 5);
  warmPanel.rotation.x = Math.PI / 2;

  const rimPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 6),
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }),
  );
  rimPanel.position.set(-8, 5, -6);
  rimPanel.lookAt(0, 0, 0);

  envScene.add(warmPanel, rimPanel);
  const rt = pmrem.fromScene(envScene, 0.04);
  warmPanel.geometry.dispose();
  (warmPanel.material as THREE.Material).dispose();
  rimPanel.geometry.dispose();
  (rimPanel.material as THREE.Material).dispose();
  pmrem.dispose();
  return rt;
}

function createShaderFlame(
  x: number,
  y: number,
  z: number,
  options: {
    scale?: number;
    outerColor?: number;
    midColor?: number;
    coreColor?: number;
    lightColor?: number;
    lightIntensity?: number;
    lightDistance?: number;
    phase?: number;
    withLight?: boolean;
  } = {},
): AnimatedFlame {
  const scale = options.scale ?? 1;
  const phase = options.phase ?? Math.random() * Math.PI * 2;
  const group = new THREE.Group();
  group.position.set(x, y, z);

  const uniforms = {
    uTime: { value: 0 },
    uPhase: { value: phase },
    uOuterColor: { value: new THREE.Color(options.outerColor ?? 0xe82a00) },
    uMidColor: { value: new THREE.Color(options.midColor ?? 0xff941a) },
    uCoreColor: { value: new THREE.Color(options.coreColor ?? 0xfff7cc) },
  };

  const mat = new THREE.ShaderMaterial({
    vertexShader: FIRE_VERT,
    fragmentShader: FIRE_FRAG,
    uniforms,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // 2 crossed planes (0° & 90°) for lush 360-degree volumetric fire with 33% fewer fragments
  const planeGeo = new THREE.PlaneGeometry(1.18 * scale, 1.75 * scale, 4, 8);
  planeGeo.translate(0, 0.82 * scale, 0);
  for (let i = 0; i < 2; i++) {
    const p = new THREE.Mesh(planeGeo, mat);
    p.rotation.y = (i * Math.PI) / 2 + Math.PI / 4;
    group.add(p);
  }

  // Hot glowing ember base disc
  const emberDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.42 * scale, 16),
    new THREE.MeshBasicMaterial({
      color: options.midColor ?? 0xff7b00,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  emberDisc.rotation.x = -Math.PI / 2;
  emberDisc.position.y = 0.04;
  group.add(emberDisc);

  let light: THREE.PointLight | undefined;
  const baseLightIntensity = options.lightIntensity ?? 5.0;
  if (options.withLight !== false) {
    light = new THREE.PointLight(
      options.lightColor ?? 0xff7b29,
      baseLightIntensity,
      options.lightDistance ?? 13,
      1.6,
    );
    light.position.set(0, 0.95 * scale, 0);
    group.add(light);
  }

  return { group, uniforms, light, baseLightIntensity, phase };
}

function createParticleSystem(
  count: number,
  color: number,
  size: number,
  bounds: ParticleSystemHandle['bounds'],
  mode: ParticleSystemHandle['mode'],
  spriteTex: THREE.Texture,
  opacity = 0.88,
): ParticleSystemHandle {
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = bounds.minX + Math.random() * (bounds.maxX - bounds.minX);
    positions[i * 3 + 1] = bounds.minY + Math.random() * (bounds.maxY - bounds.minY);
    positions[i * 3 + 2] = bounds.minZ + Math.random() * (bounds.maxZ - bounds.minZ);
    if (mode === 'RISE') {
      velocities[i * 3] = (Math.random() - 0.5) * 0.5;
      velocities[i * 3 + 1] = 0.95 + Math.random() * 1.5;
      velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.5;
    } else if (mode === 'RAIN') {
      velocities[i * 3] = -2.2;
      velocities[i * 3 + 1] = -(13 + Math.random() * 7);
      velocities[i * 3 + 2] = 0.85;
    } else if (mode === 'SAND') {
      velocities[i * 3] = 3.2 + Math.random() * 2.6;
      velocities[i * 3 + 1] = (Math.random() - 0.5) * 0.3;
      velocities[i * 3 + 2] = 0.7 + Math.random() * 0.8;
    } else if (mode === 'PETAL') {
      velocities[i * 3] = 0.55 + Math.random() * 0.75;
      velocities[i * 3 + 1] = -(0.38 + Math.random() * 0.45);
      velocities[i * 3 + 2] = 0.25 + Math.random() * 0.48;
    } else {
      velocities[i * 3] = (Math.random() - 0.5) * 0.32;
      velocities[i * 3 + 1] = 0.22 + Math.random() * 0.38;
      velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.32;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color,
    size,
    map: spriteTex,
    alphaTest: 0.01,
    transparent: true,
    opacity,
    blending: mode === 'PETAL' ? THREE.NormalBlending : THREE.AdditiveBlending,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  return { points, velocities, bounds, mode };
}

function addDuelZoneFrame(
  root: THREE.Group,
  accentHex: number,
  secondaryHex: number,
  pulsers: SceneHandles['pulsers'],
): void {
  const frameMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.35,
    metalness: 0.85,
    roughness: 0.22,
  });
  pulsers.push({ mat: frameMat, base: 0.34, amp: 0.14, speed: 1.6, phase: 0 });

  const w = 12.6;
  const d = 7.4;
  const barThickness = 0.095;
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, barThickness), frameMat);
  topBar.position.set(0, 0.04, -d / 2);
  const botBar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, barThickness), frameMat);
  botBar.position.set(0, 0.04, d / 2);
  const leftBar = new THREE.Mesh(new THREE.BoxGeometry(barThickness, 0.06, d), frameMat);
  leftBar.position.set(-w / 2, 0.04, 0);
  const rightBar = new THREE.Mesh(new THREE.BoxGeometry(barThickness, 0.06, d), frameMat);
  rightBar.position.set(w / 2, 0.04, 0);

  const cornerGeo = new THREE.OctahedronGeometry(0.19, 0);
  for (const [cx, cz] of [
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [-w / 2, d / 2],
    [w / 2, d / 2],
  ] as [number, number][]) {
    const c = new THREE.Mesh(cornerGeo, frameMat);
    c.position.set(cx, 0.13, cz);
    root.add(c);
  }

  const dividerMat = new THREE.MeshBasicMaterial({
    color: secondaryHex,
    transparent: true,
    opacity: 0.35,
  });
  const divider = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.4, 0.055), dividerMat);
  divider.rotation.x = -Math.PI / 2;
  divider.position.set(0, 0.032, 0);

  root.add(topBar, botBar, leftBar, rightBar, divider);
}

function createFloorAura(
  radius: number,
  colorA: number,
  colorB: number,
  stutter = false,
): { mesh: THREE.Mesh; uniforms: ShaderTimeUniform } {
  const uniforms = {
    uTime: { value: 0 },
    uColorA: { value: new THREE.Color(colorA) },
    uColorB: { value: new THREE.Color(colorB) },
    uStutter: { value: stutter ? 1.0 : 0.0 },
  };
  const mat = new THREE.ShaderMaterial({
    vertexShader: AURA_VERT,
    fragmentShader: AURA_FRAG,
    uniforms,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.03;
  return { mesh, uniforms };
}

function createMistLayer(
  width: number,
  depth: number,
  y: number,
  color: number,
  opacity: number,
  dirX: number,
  dirY: number,
): { mesh: THREE.Mesh; uniforms: ShaderTimeUniform } {
  const uniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(color) },
    uOpacity: { value: opacity },
    uDir: { value: new THREE.Vector2(dirX, dirY) },
  };
  const mat = new THREE.ShaderMaterial({
    vertexShader: MIST_VERT,
    fragmentShader: MIST_FRAG,
    uniforms,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  return { mesh, uniforms };
}

// ============================================================================
// 1. MANSIÓN DE LOS JOESTAR (Burning Victorian Grand Hall · 1888)
// ============================================================================
function buildJoestarMansion(scene: THREE.Scene, isMobile: boolean): SceneHandles {
  const h = createEmptyHandles();
  const { root, flames, shaderUniforms, particles, pulsers, textures } = h;

  scene.background = new THREE.Color(0x130605);
  scene.fog = new THREE.FogExp2(0x1d0907, 0.024);

  root.add(new THREE.AmbientLight(0x5e2a1e, 1.25));
  const dirLight = new THREE.DirectionalLight(0xffb570, 1.3);
  dirLight.position.set(5, 16, 7);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(isMobile ? 512 : 1024, isMobile ? 512 : 1024);
  dirLight.shadow.camera.left = -13;
  dirLight.shadow.camera.right = 13;
  dirLight.shadow.camera.top = 10;
  dirLight.shadow.camera.bottom = -10;
  root.add(dirLight);

  // PBR Mahogany Floorboards (Color + Bump)
  const woodTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, hh) => {
      ctx.fillStyle = '#24110b';
      ctx.fillRect(0, 0, w, hh);
      const planks = 8;
      const ph = hh / planks;
      for (let i = 0; i < planks; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#2f160e' : '#200f09';
        ctx.fillRect(0, i * ph, w, ph - 2);
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.lineWidth = 2;
        ctx.strokeRect(0, i * ph, w, ph);
        ctx.strokeStyle = 'rgba(255,180,110,0.065)';
        for (let g = 0; g < 6; g++) {
          ctx.beginPath();
          ctx.moveTo(0, i * ph + (g + 0.5) * (ph / 6));
          ctx.bezierCurveTo(
            w * 0.3,
            i * ph + g * 8 + 4,
            w * 0.7,
            i * ph + g * 8 - 3,
            w,
            i * ph + (g + 0.5) * (ph / 6),
          );
          ctx.stroke();
        }
      }
    },
    6,
    4,
  );
  const woodBump = makeCanvasTexture(
    256,
    256,
    (ctx, w, hh) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, hh);
      const ph = hh / 8;
      ctx.strokeStyle = '#181818';
      ctx.lineWidth = 3;
      for (let i = 0; i < 8; i++) ctx.strokeRect(0, i * ph, w, ph);
    },
    6,
    4,
    false,
  );
  textures.push(woodTex, woodBump);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 24),
    new THREE.MeshStandardMaterial({
      map: woodTex,
      bumpMap: woodBump,
      bumpScale: 0.06,
      roughness: 0.55,
      metalness: 0.16,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  // Crimson & Gold Joestar Carpet with 5-Point Star Crest
  const carpetTex = makeCanvasTexture(512, 512, (ctx, w, hh) => {
    ctx.fillStyle = '#5e0e1a';
    ctx.fillRect(0, 0, w, hh);
    ctx.strokeStyle = '#d4a238';
    ctx.lineWidth = 18;
    ctx.strokeRect(18, 18, w - 36, hh - 36);
    ctx.strokeStyle = '#f2c12e';
    ctx.lineWidth = 4;
    ctx.strokeRect(42, 42, w - 84, hh - 84);
    ctx.strokeStyle = 'rgba(242,193,46,0.22)';
    ctx.lineWidth = 3;
    for (let y = 70; y < hh - 70; y += 64) {
      for (let x = 70; x < w - 70; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, y - 18);
        ctx.lineTo(x + 18, y);
        ctx.lineTo(x, y + 18);
        ctx.lineTo(x - 18, y);
        ctx.closePath();
        ctx.stroke();
      }
    }
    ctx.save();
    ctx.translate(w / 2, hh / 2);
    ctx.fillStyle = 'rgba(242,193,46,0.22)';
    ctx.strokeStyle = 'rgba(242,193,46,0.6)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 82 : 36;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  });
  textures.push(carpetTex);

  const carpet = new THREE.Mesh(
    new THREE.PlaneGeometry(11.8, 6.9),
    new THREE.MeshStandardMaterial({ map: carpetTex, roughness: 0.86, metalness: 0.08 }),
  );
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.y = 0.015;
  carpet.receiveShadow = true;
  root.add(carpet);

  addDuelZoneFrame(root, 0xf2c12e, 0xff7b29, pulsers);
  const floorAura = createFloorAura(2.4, 0xff7b29, 0xf2c12e);
  shaderUniforms.push(floorAura.uniforms);
  root.add(floorAura.mesh);

  const marbleMat = new THREE.MeshStandardMaterial({ color: 0xdfd3bf, roughness: 0.35, metalness: 0.12 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x3b1c12, roughness: 0.65 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf2c12e, roughness: 0.2, metalness: 0.92 });
  const crimsonMat = new THREE.MeshStandardMaterial({ color: 0x7c1222, roughness: 0.82 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x3b2c27, roughness: 0.85 });

  // Grand Victorian Staircase rising along upper edge
  for (let s = 0; s < 5; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(10.8 - s * 0.4, 0.28, 0.55), darkWoodMat);
    step.position.set(0, 0.14 + s * 0.26, -4.65 - s * 0.48);
    step.castShadow = true;
    step.receiveShadow = true;
    const runner = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.3, 0.57), crimsonMat);
    runner.position.set(0, 0.15 + s * 0.26, -4.65 - s * 0.48);
    root.add(step, runner);
  }
  for (const bx of [-4.9, 4.9]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.55, 0.34), darkWoodMat);
    post.position.set(bx, 0.78, -4.45);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 14), goldMat);
    finial.position.set(bx, 1.66, -4.45);
    root.add(post, finial);
  }

  // Winged Goddess Statue on upper landing
  const goddessGroup = new THREE.Group();
  goddessGroup.position.set(0, 1.4, -6.4);
  const gPedestal = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.92, 1.6), marbleMat);
  gPedestal.position.y = 0.46;
  const gTrim = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.12, 1.7), goldMat);
  gTrim.position.y = 0.94;
  const gBody = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.44, 1.55, 12), marbleMat);
  gBody.position.y = 1.7;
  const gHead = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 14), marbleMat);
  gHead.position.y = 2.6;
  const wingGeo = new THREE.BoxGeometry(0.98, 1.3, 0.12);
  const leftWing = new THREE.Mesh(wingGeo, marbleMat);
  leftWing.position.set(-0.62, 2.05, -0.15);
  leftWing.rotation.z = 0.38;
  const rightWing = new THREE.Mesh(wingGeo, marbleMat);
  rightWing.position.set(0.62, 2.05, -0.15);
  rightWing.rotation.z = -0.38;
  const spear = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.75, 8), goldMat);
  spear.position.set(0.58, 2.15, 0.25);
  spear.rotation.z = -0.22;
  goddessGroup.add(gPedestal, gTrim, gBody, gHead, leftWing, rightWing, spear);
  root.add(goddessGroup);

  // 6 Fluted Marble Pillars with Brass Capitals
  for (const [px, pz] of [
    [-8.3, -4.6],
    [-8.3, 0],
    [-8.3, 4.6],
    [8.3, -4.6],
    [8.3, 0],
    [8.3, 4.6],
  ] as [number, number][]) {
    const pGroup = new THREE.Group();
    pGroup.position.set(px, 0, pz);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.44, 1.24), marbleMat);
    base.position.y = 0.22;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.47, 4.5, 16), marbleMat);
    shaft.position.y = 2.45;
    shaft.castShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.36, 1.28), goldMat);
    cap.position.y = 4.75;
    pGroup.add(base, shaft, cap);
    root.add(pGroup);
  }

  // 4 Grand Stone Fireplaces with GLSL Volumetric Roaring Fire
  const hearthSpots: [number, number, number][] = [
    [-7.7, 0, -2.3],
    [-7.7, 0, 2.3],
    [7.7, 0, -2.3],
    [7.7, 0, 2.3],
  ];
  hearthSpots.forEach(([hx, hy, hz], i) => {
    const fp = new THREE.Group();
    fp.position.set(hx, hy, hz);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.36, 1.75), stoneMat);
    base.position.y = 0.18;
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.36, 2.3, 1.75), stoneMat);
    backWall.position.set(hx < 0 ? -0.56 : 0.56, 1.15, 0);
    const mantel = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.24, 1.95), darkWoodMat);
    mantel.position.set(hx < 0 ? -0.2 : 0.2, 2.34, 0);
    const log1 = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.95, 8), darkWoodMat);
    log1.rotation.x = Math.PI / 2;
    log1.rotation.z = 0.22;
    log1.position.set(0, 0.42, 0);
    fp.add(base, backWall, mantel, log1);
    root.add(fp);

    const flame = createShaderFlame(hx, hy + 0.34, hz, {
      scale: 1.45,
      outerColor: 0xe62600,
      midColor: 0xff8c1a,
      coreColor: 0xfff6c2,
      lightColor: 0xff6a1a,
      lightIntensity: 6.2,
      lightDistance: 16,
      withLight: i === 0 || i === 3,
      phase: i * 1.57,
    });
    flames.push(flame);
    root.add(flame.group);
  });

  // Perimeter burning flames
  const cornerFlames: [number, number][] = [
    [-5.8, -5.1],
    [5.8, -5.1],
    [-6.6, 5.1],
    [6.6, 5.1],
    [-2.5, -5.8],
    [2.5, -5.8],
  ];
  cornerFlames.forEach(([cx, cz], i) => {
    const f = createShaderFlame(cx, 0.06, cz, {
      scale: 1.15,
      outerColor: 0xd92400,
      midColor: 0xff7b00,
      coreColor: 0xffea8a,
      withLight: false,
      phase: i * 1.9 + 0.4,
    });
    flames.push(f);
    root.add(f.group);
  });

  // Soft-glowing rising embers & golden sparks
  const orbTex = makeSpriteTexture('ORB');
  textures.push(orbTex);
  const embers = createParticleSystem(
    isMobile ? 80 : 150,
    0xff8a24,
    0.34,
    { minX: -11.5, maxX: 11.5, minY: 0.1, maxY: 8.5, minZ: -7.5, maxZ: 7.5 },
    'RISE',
    orbTex,
    0.92,
  );
  const sparks = createParticleSystem(
    isMobile ? 45 : 85,
    0xffe678,
    0.22,
    { minX: -10, maxX: 10, minY: 0.2, maxY: 7.2, minZ: -6.5, maxZ: 6.5 },
    'RISE',
    orbTex,
    0.88,
  );
  particles.push(embers, sparks);
  root.add(embers.points, sparks.points);

  return h;
}

// ============================================================================
// 2. OGRE STREET (Rainy Victorian London Alley · 1888)
// ============================================================================
function buildOgreStreet(scene: THREE.Scene, isMobile: boolean): SceneHandles {
  const h = createEmptyHandles();
  const { root, flames, shaderUniforms, particles, pulsers, textures } = h;

  scene.background = new THREE.Color(0x060a13);
  scene.fog = new THREE.FogExp2(0x0a111f, 0.034);

  root.add(new THREE.AmbientLight(0x3a5280, 1.15));
  const moonLight = new THREE.DirectionalLight(0x8db8ff, 1.25);
  moonLight.position.set(-7, 16, -5);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(isMobile ? 512 : 1024, isMobile ? 512 : 1024);
  root.add(moonLight);

  // PBR Wet Cobblestone Texture + Bump Map
  const cobbleTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, hh) => {
      ctx.fillStyle = '#0e141f';
      ctx.fillRect(0, 0, w, hh);
      const rows = 10;
      const cols = 8;
      const rh = hh / rows;
      const cw = w / cols;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (cw / 2);
        for (let c = -1; c <= cols; c++) {
          const shade = 24 + ((r * 13 + c * 7) % 18);
          ctx.fillStyle = `rgb(${shade}, ${shade + 7}, ${shade + 18})`;
          ctx.fillRect(c * cw + offset + 3, r * rh + 3, cw - 6, rh - 6);
          ctx.strokeStyle = 'rgba(150,195,255,0.12)';
          ctx.strokeRect(c * cw + offset + 3, r * rh + 3, cw - 6, rh - 6);
        }
      }
    },
    5,
    3.5,
  );
  const cobbleBump = makeCanvasTexture(
    256,
    256,
    (ctx, w, hh) => {
      ctx.fillStyle = '#151515';
      ctx.fillRect(0, 0, w, hh);
      const rh = hh / 10;
      const cw = w / 8;
      ctx.fillStyle = '#d0d0d0';
      for (let r = 0; r < 10; r++) {
        const offset = (r % 2) * (cw / 2);
        for (let c = -1; c <= 8; c++) {
          ctx.fillRect(c * cw + offset + 2, r * rh + 2, cw - 4, rh - 4);
        }
      }
    },
    5,
    3.5,
    false,
  );
  textures.push(cobbleTex, cobbleBump);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 24),
    new THREE.MeshStandardMaterial({
      map: cobbleTex,
      bumpMap: cobbleBump,
      bumpScale: 0.08,
      roughness: 0.22,
      metalness: 0.42,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  addDuelZoneFrame(root, 0x60a5fa, 0xf59e0b, pulsers);

  // 4 GLSL Animated Wet Puddles with Multi-Drop Raindrop Ripples
  const puddleCoords: [number, number, number][] = [
    [-6.5, -4.4, 1.45],
    [6.7, -4.2, 1.35],
    [-6.7, 4.3, 1.5],
    [6.5, 4.5, 1.3],
  ];
  puddleCoords.forEach(([px, pz, rad], i) => {
    const uniforms = { uTime: { value: 0 }, uPhase: { value: i * 1.7 } };
    shaderUniforms.push(uniforms);
    const pMat = new THREE.ShaderMaterial({
      vertexShader: PUDDLE_VERT,
      fragmentShader: PUDDLE_FRAG,
      uniforms,
      transparent: true,
      depthWrite: false,
    });
    const puddle = new THREE.Mesh(new THREE.PlaneGeometry(rad * 2, rad * 2), pMat);
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.set(px, 0.022, pz);
    root.add(puddle);
  });

  // Victorian Brick Facades with Glowing Pub Windows & Iron Cornices
  const brickMat = new THREE.MeshStandardMaterial({ color: 0x261d24, roughness: 0.88 });
  const winGlowMat = new THREE.MeshBasicMaterial({ color: 0xffc46b, transparent: true, opacity: 0.78 });
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x4b3423, roughness: 0.85 });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x3e2718, roughness: 0.82 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x181c24, metalness: 0.9, roughness: 0.24 });

  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(1.6, 4.8, 16.5), brickMat);
    wall.position.set(side * 9.5, 2.4, 0);
    wall.castShadow = true;
    const ledge = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.24, 16.6), ironMat);
    ledge.position.set(side * 9.4, 4.7, 0);
    root.add(wall, ledge);

    for (const wz of [-4.2, 0, 4.2]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.45, 1.2), ironMat);
      frame.position.set(side * 8.68, 2.65, wz);
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 1.24), winGlowMat);
      pane.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      pane.position.set(side * 8.59, 2.65, wz);
      root.add(frame, pane);
    }
  }

  // Crates & Barrels with Iron Hoops
  for (const [px, pz, isBarrel] of [
    [-7.9, -3.7, false],
    [-7.4, 3.6, true],
    [7.8, -3.5, true],
    [7.9, 3.4, false],
  ] as [number, number, boolean][]) {
    if (isBarrel) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.38, 1.05, 12), barrelMat);
      barrel.position.set(px, 0.525, pz);
      barrel.castShadow = true;
      for (const hy of [0.3, 0.78]) {
        const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.032, 6, 16), ironMat);
        hoop.rotation.x = Math.PI / 2;
        hoop.position.set(px, hy, pz);
        root.add(hoop);
      }
      root.add(barrel);
    } else {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.9, 0.95), crateMat);
      crate.position.set(px, 0.45, pz);
      crate.rotation.y = 0.28;
      crate.castShadow = true;
      const topCrate = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.58, 0.62), crateMat);
      topCrate.position.set(px + 0.08, 1.18, pz - 0.05);
      topCrate.rotation.y = -0.35;
      root.add(crate, topCrate);
    }
  }

  // 4 Victorian Gas Streetlamps with GLSL Flickering Flames & Volumetric Glow Cones
  const lampCoords: [number, number][] = [
    [-7.8, -1.8],
    [-7.8, 2.2],
    [7.8, -1.8],
    [7.8, 2.2],
  ];
  lampCoords.forEach(([lx, lz], i) => {
    const lamp = new THREE.Group();
    lamp.position.set(lx, 0, lz);
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.6, 8), ironMat);
    plinth.position.y = 0.3;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.13, 3.6, 8), ironMat);
    post.position.y = 2.0;
    post.castShadow = true;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.44, 0.4, 6), ironMat);
    cap.position.y = 4.1;
    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.19, 0.52, 6),
      new THREE.MeshBasicMaterial({ color: 0xffd27d, transparent: true, opacity: 0.64 }),
    );
    glass.position.y = 3.7;
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(0.75, 14, 14),
      new THREE.MeshBasicMaterial({
        color: 0xffb84d,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    halo.position.y = 3.68;
    lamp.add(plinth, post, cap, glass, halo);
    root.add(lamp);

    const flame = createShaderFlame(lx, 3.44, lz, {
      scale: 0.58,
      outerColor: 0xff922b,
      midColor: 0xffd43b,
      coreColor: 0xffffff,
      lightColor: 0xffbb55,
      lightIntensity: 5.8,
      lightDistance: 16,
      withLight: i === 0 || i === 3,
      phase: i * 1.8,
    });
    flames.push(flame);
    root.add(flame.group);
  });

  // GLSL Volumetric Drifting London Fog Layer
  const fogLayer = createMistLayer(26, 16, 0.42, 0x7a96c2, 0.18, 0.65, 0.18);
  shaderUniforms.push(fogLayer.uniforms);
  root.add(fogLayer.mesh);

  // Elongated Diagonal Raindrop Streak Particles
  const rainTex = makeSpriteTexture('RAIN');
  textures.push(rainTex);
  const rain = createParticleSystem(
    isMobile ? 140 : 260,
    0xa5d2ff,
    0.52,
    { minX: -12.5, maxX: 12.5, minY: 0, maxY: 11.5, minZ: -8.5, maxZ: 8.5 },
    'RAIN',
    rainTex,
    0.68,
  );
  particles.push(rain);
  root.add(rain.points);

  return h;
}

// ============================================================================
// 2b. WINDKNIGHT'S LOT (Sunlit Green Alpine Valley, Village & (P)luck · 1888)
// ============================================================================
function buildWindknightsLot(scene: THREE.Scene, isMobile: boolean): SceneHandles {
  const h = createEmptyHandles();
  const { root, shaderUniforms, particles, pulsers, bobbers, swayers, textures } = h;

  // Bright daytime alpine sky & sunlit mountain haze
  scene.background = new THREE.Color(0x5ea8e6);
  scene.fog = new THREE.FogExp2(0x8ec8ea, 0.016);

  root.add(new THREE.HemisphereLight(0xdff4ff, 0x3b6e2f, 1.15));
  root.add(new THREE.AmbientLight(0xfff5e4, 0.65));
  const sunLight = new THREE.DirectionalLight(0xfff3d4, 1.85);
  sunLight.position.set(-9, 18, -7);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(isMobile ? 512 : 1024, isMobile ? 512 : 1024);
  root.add(sunLight);

  // PBR Lush Meadow Grass + Sunlit Stone Plaza Tiles + Bump
  const grassTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, hh) => {
      ctx.fillStyle = '#3b7330';
      ctx.fillRect(0, 0, w, hh);

      // Soft sunlit meadow patches
      for (let i = 0; i < 42; i++) {
        const mx = (i * 97) % w;
        const my = (i * 151) % hh;
        const r = 24 + (i % 28);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(92, 160, 62, 0.34)' : 'rgba(42, 92, 36, 0.32)';
        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Fine grass blades
      for (let i = 0; i < 900; i++) {
        const gx = (i * 53 + (i % 7) * 19) % w;
        const gy = (i * 89 + (i % 11) * 13) % hh;
        ctx.strokeStyle =
          i % 3 === 0
            ? 'rgba(134, 198, 84, 0.42)'
            : i % 3 === 1
              ? 'rgba(66, 130, 48, 0.45)'
              : 'rgba(34, 76, 30, 0.42)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx + ((i % 5) - 2) * 1.4, gy - 6 - (i % 5));
        ctx.stroke();
      }

      // Tiny meadow wildflowers (white/gold)
      for (let i = 0; i < 36; i++) {
        const fx = (i * 131 + 29) % w;
        const fy = (i * 197 + 41) % hh;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 248, 200, 0.7)' : 'rgba(246, 208, 76, 0.65)';
        ctx.beginPath();
        ctx.arc(fx, fy, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    6,
    4,
  );
  const grassBump = makeCanvasTexture(
    256,
    256,
    (ctx, w, hh) => {
      ctx.fillStyle = '#7c7c7c';
      ctx.fillRect(0, 0, w, hh);
      for (let i = 0; i < 600; i++) {
        const x = (i * 37) % w;
        const y = (i * 71) % hh;
        ctx.fillStyle = i % 2 === 0 ? '#a8a8a8' : '#565656';
        ctx.fillRect(x, y, 2, 5);
      }
    },
    6,
    4,
    false,
  );
  textures.push(grassTex, grassBump);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(38, 26),
    new THREE.MeshStandardMaterial({
      map: grassTex,
      bumpMap: grassBump,
      bumpScale: 0.06,
      roughness: 0.9,
      metalness: 0.02,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  // Subtle sunlit medieval cobblestone courtyard in the center duel area
  const plazaTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, hh) => {
      ctx.fillStyle = '#736c5e';
      ctx.fillRect(0, 0, w, hh);
      for (let y = 0; y < hh; y += 32) {
        const off = ((y / 32) % 2) * 16;
        for (let x = -16; x < w + 16; x += 32) {
          const s = ((x * 5 + y * 9) % 3) * 10;
          ctx.fillStyle = `rgb(${152 + s}, ${145 + s}, ${130 + s})`;
          ctx.fillRect(x + off + 2, y + 2, 28, 28);
        }
      }
    },
    4,
    3,
  );
  textures.push(plazaTex);
  const plaza = new THREE.Mesh(
    new THREE.PlaneGeometry(11.6, 8.2),
    new THREE.MeshStandardMaterial({
      map: plazaTex,
      roughness: 0.84,
      metalness: 0.05,
    }),
  );
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.y = 0.015;
  plaza.receiveShadow = true;
  root.add(plaza);

  addDuelZoneFrame(root, 0x4ade80, 0xf2c12e, pulsers);

  // GLSL Sunlit Hamon / (P)luck Crest Floor Aura
  const aura = createFloorAura(3.25, 0x4ade80, 0xf2c12e);
  shaderUniforms.push(aura.uniforms);
  root.add(aura.mesh);

  // Shared Daytime Medieval Materials
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xb9b19e, roughness: 0.76, metalness: 0.06 });
  const darkStoneMat = new THREE.MeshStandardMaterial({ color: 0x7b7870, roughness: 0.84, metalness: 0.08 });
  const mountainMat = new THREE.MeshStandardMaterial({ color: 0x5c6862, roughness: 0.9, metalness: 0.04 });
  const hillGrassMat = new THREE.MeshStandardMaterial({ color: 0x4a8a38, roughness: 0.88 });
  const plasterMat = new THREE.MeshStandardMaterial({ color: 0xe6dcc6, roughness: 0.8 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x9b4632, roughness: 0.72 });
  const spireRoofMat = new THREE.MeshStandardMaterial({ color: 0x46525e, roughness: 0.65, metalness: 0.18 });
  const timberMat = new THREE.MeshStandardMaterial({ color: 0x523724, roughness: 0.85 });
  const leafDarkMat = new THREE.MeshStandardMaterial({ color: 0x2d6a2e, roughness: 0.84 });
  const leafBrightMat = new THREE.MeshStandardMaterial({ color: 0x58a33e, roughness: 0.82 });
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0xfff0b8,
    emissive: 0xf5b841,
    emissiveIntensity: 0.45,
    roughness: 0.25,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf2c12e,
    emissive: 0xa67c10,
    emissiveIntensity: 0.4,
    metalness: 0.92,
    roughness: 0.18,
  });
  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0xf0f7ff,
    emissive: 0x7dd3fc,
    emissiveIntensity: 0.45,
    metalness: 0.95,
    roughness: 0.1,
  });
  pulsers.push({ mat: bladeMat, base: 0.42, amp: 0.28, speed: 2.5, phase: 0 });

  // Upper Center Landmark: Sunlit Knight's Stone Shrine & Gleaming Sword (P)luck!
  const pedestal = new THREE.Group();
  pedestal.position.set(0, 0, -5.65);
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.3, 2.0), darkStoneMat);
  step1.position.y = 0.15;
  step1.receiveShadow = true;
  const step2 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.32, 1.3), stoneMat);
  step2.position.y = 0.46;
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.72, 0.72, 8), stoneMat);
  plinth.position.y = 0.98;
  plinth.castShadow = true;
  pedestal.add(step1, step2, plinth);

  const pluckSword = new THREE.Group();
  pluckSword.position.set(0, 2.32, 0);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.55, 0.05), bladeMat);
  blade.position.y = 0.12;
  const bladeTip = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.35, 4), bladeMat);
  bladeTip.position.y = -0.82;
  bladeTip.rotation.x = Math.PI;
  bladeTip.rotation.y = Math.PI / 4;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.11, 0.14), goldMat);
  guard.position.y = 0.88;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.42, 8), timberMat);
  grip.position.y = 1.14;
  const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), goldMat);
  pommel.position.y = 1.4;
  pluckSword.add(blade, bladeTip, guard, grip, pommel);

  const pluckLight = new THREE.PointLight(0xffe799, 3.2, 10, 1.7);
  pluckLight.position.set(0, 2.5, 0.4);
  pedestal.add(pluckSword, pluckLight);
  root.add(pedestal);
  bobbers.push({ obj: pluckSword, baseY: 2.32, ampY: 0.16, speed: 2.0, phase: 0, spinY: 0.85 });

  // Sunlit Alpine Mountains, Rolling Green Hills & Village Church Spire at Upper Corners
  for (const side of [-1, 1] as const) {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(3.4, 12, 8), hillGrassMat);
    hill.scale.set(1.3, 0.45, 0.9);
    hill.position.set(side * 9.5, 0.3, -5.8);
    root.add(hill);

    const crag1 = new THREE.Mesh(new THREE.ConeGeometry(2.7, 5.2, 6), mountainMat);
    crag1.position.set(side * 10.6, 2.5, -6.5);
    crag1.rotation.y = side * 0.4;
    const crag2 = new THREE.Mesh(new THREE.ConeGeometry(1.9, 3.4, 5), mountainMat);
    crag2.position.set(side * 8.1, 1.65, -6.9);
    root.add(crag1, crag2);

    // Village Stone Tower / Church Bell Spire
    const tower = new THREE.Group();
    tower.position.set(side * 8.2, 0, -4.7);
    const towerBody = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.96, 3.8, 8), stoneMat);
    towerBody.position.y = 1.9;
    towerBody.castShadow = true;
    const towerSpire = new THREE.Mesh(new THREE.ConeGeometry(1.04, 1.85, 8), spireRoofMat);
    towerSpire.position.y = 4.72;
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.62, 0.16), windowMat);
    win.position.set(-side * 0.68, 2.6, 0.4);
    win.rotation.y = -side * 0.55;
    tower.add(towerBody, towerSpire, win);
    root.add(tower);
  }

  // Sunlit Medieval Tudor Cottages with Terracotta Roofs
  for (const [hx, hz, rotY] of [
    [-9.1, -1.6, 0.14],
    [-9.2, 2.4, -0.08],
    [9.1, -1.6, -0.14],
    [9.2, 2.4, 0.08],
  ] as [number, number, number][]) {
    const house = new THREE.Group();
    house.position.set(hx, 0, hz);
    house.rotation.y = rotY;
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.5, 2.5), darkStoneMat);
    base.position.y = 0.25;
    const walls = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.65, 2.38), plasterMat);
    walls.position.y = 1.32;
    walls.castShadow = true;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.92, 1.5, 4), roofMat);
    roof.position.y = 2.88;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.14, 2.46), timberMat);
    beam.position.y = 2.12;
    const houseWin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.5, 0.46), windowMat);
    houseWin.position.set(hx < 0 ? 1.04 : -1.04, 1.38, 0);
    house.add(base, walls, roof, beam, houseWin);
    root.add(house);
  }

  // Lush Leafy Valley Trees & Bushes swaying gently in the mountain breeze!
  const treeCoords: [number, number, number][] = [
    [-6.9, -4.3, 1.15],
    [-7.1, 0.4, 1.0],
    [-6.9, 4.3, 1.1],
    [6.9, -4.3, 1.1],
    [7.1, 0.4, 1.05],
    [6.9, 4.3, 1.15],
    [-4.3, -5.8, 0.9],
    [4.3, -5.8, 0.92],
  ];
  treeCoords.forEach(([tx, tz, sc], idx) => {
    const tree = new THREE.Group();
    tree.position.set(tx, 0, tz);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * sc, 0.22 * sc, 1.25 * sc, 7), timberMat);
    trunk.position.y = 0.62 * sc;
    trunk.castShadow = true;
    const canopy = new THREE.Group();
    canopy.position.y = 1.35 * sc;
    const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.85 * sc, 1), idx % 2 === 0 ? leafBrightMat : leafDarkMat);
    c1.castShadow = true;
    const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62 * sc, 1), leafBrightMat);
    c2.position.set(0.32 * sc, 0.42 * sc, 0.16 * sc);
    const c3 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.56 * sc, 1), leafDarkMat);
    c3.position.set(-0.34 * sc, 0.25 * sc, -0.18 * sc);
    canopy.add(c1, c2, c3);
    tree.add(trunk, canopy);
    root.add(tree);
    swayers.push({ obj: canopy, ampZ: 0.045, speed: 1.45 + (idx % 3) * 0.25, phase: idx * 0.9 });
  });

  // Low Grass Bushes & Mossy Valley Rocks along the plaza border
  for (const [bx, bz, r] of [
    [-6.4, -2.1, 0.42],
    [-6.3, 2.3, 0.48],
    [6.4, -2.1, 0.45],
    [6.3, 2.3, 0.4],
    [-3.1, -5.4, 0.38],
    [3.1, -5.4, 0.4],
  ] as [number, number, number][]) {
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), leafBrightMat);
    bush.scale.set(1.25, 0.72, 1.15);
    bush.position.set(bx, r * 0.55, bz);
    root.add(bush);
  }

  // Light sunlit alpine cloud/breeze mist
  const mist = createMistLayer(36, 24, 0.22, 0xe8f6ff, 0.13, 0.035, 0.015);
  shaderUniforms.push(mist.uniforms);
  root.add(mist.mesh);

  // Drifting sunlit meadow pollen & golden dandelion motes
  const petalTex = makeSpriteTexture('PETAL');
  textures.push(petalTex);
  const pollen = createParticleSystem(
    isMobile ? 55 : 105,
    0xfef08a,
    0.26,
    { minX: -12, maxX: 12, minY: 0.3, maxY: 6.5, minZ: -7.5, maxZ: 7.5 },
    'PETAL',
    petalTex,
    0.72,
  );
  particles.push(pollen);
  root.add(pollen.points);

  return h;
}

// ============================================================================
// 4. CASTILLO DE DIO (Gothic Vampire Fortress, Spires & Stone Mask Throne · 1888)
// ============================================================================
function buildCastilloDeDio(scene: THREE.Scene, isMobile: boolean): SceneHandles {
  const h = createEmptyHandles();
  const { root, flames, shaderUniforms, particles, pulsers, bobbers, textures } = h;

  // Deep stormy indigo-violet Phantom Blood night sky
  scene.background = new THREE.Color(0x110c24);
  scene.fog = new THREE.FogExp2(0x1b1336, 0.022);

  root.add(new THREE.HemisphereLight(0x7c68b8, 0x161020, 0.95));
  root.add(new THREE.AmbientLight(0x3a2c5a, 0.85));
  const moonLight = new THREE.DirectionalLight(0xb8b2ff, 1.25);
  moonLight.position.set(8, 17, -7);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(isMobile ? 512 : 1024, isMobile ? 512 : 1024);
  root.add(moonLight);

  // PBR Dark Gothic Castle Flagstones + Mossy Cracks + Bump
  const flagstoneTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, hh) => {
      ctx.fillStyle = '#141322';
      ctx.fillRect(0, 0, w, hh);
      for (let y = 0; y < hh; y += 64) {
        const off = ((y / 64) % 2) * 48;
        for (let x = -48; x < w + 48; x += 96) {
          const v = ((x * 3 + y * 7) % 3) * 7;
          ctx.fillStyle = `rgb(${28 + v}, ${29 + v}, ${46 + v})`;
          ctx.fillRect(x + off + 3, y + 3, 90, 58);
          ctx.strokeStyle = 'rgba(10, 8, 18, 0.85)';
          ctx.lineWidth = 4;
          ctx.strokeRect(x + off + 3, y + 3, 90, 58);
        }
      }
      // Eerie dark emerald-slate lichen veins matching the card art's shadowed castle
      for (let i = 0; i < 20; i++) {
        const mx = (i * 113) % w;
        const my = (i * 167) % hh;
        ctx.fillStyle = 'rgba(20, 68, 62, 0.18)';
        ctx.beginPath();
        ctx.arc(mx, my, 20 + (i % 18), 0, Math.PI * 2);
        ctx.fill();
      }
    },
    5,
    4,
  );
  const flagstoneBump = makeCanvasTexture(
    256,
    256,
    (ctx, w, hh) => {
      ctx.fillStyle = '#181818';
      ctx.fillRect(0, 0, w, hh);
      for (let y = 0; y < hh; y += 32) {
        const off = ((y / 32) % 2) * 24;
        for (let x = -24; x < w + 24; x += 48) {
          ctx.fillStyle = '#a8a8a8';
          ctx.fillRect(x + off + 2, y + 2, 44, 28);
        }
      }
    },
    5,
    4,
    false,
  );
  textures.push(flagstoneTex, flagstoneBump);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(38, 26),
    new THREE.MeshStandardMaterial({
      map: flagstoneTex,
      bumpMap: flagstoneBump,
      bumpScale: 0.08,
      roughness: 0.78,
      metalness: 0.18,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  // Crimson Vampire Carpet Runner leading toward Dio's Throne
  const carpetMat = new THREE.MeshStandardMaterial({
    color: 0x5c0f28,
    roughness: 0.86,
    metalness: 0.08,
  });
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: 0xd4a428,
    metalness: 0.9,
    roughness: 0.24,
  });
  const runner = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 11.4), carpetMat);
  runner.rotation.x = -Math.PI / 2;
  runner.position.set(0, 0.015, -0.4);
  runner.receiveShadow = true;
  root.add(runner);
  for (const sx of [-1.62, 1.62]) {
    const trim = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 11.4), goldTrimMat);
    trim.rotation.x = -Math.PI / 2;
    trim.position.set(sx, 0.018, -0.4);
    root.add(trim);
  }

  addDuelZoneFrame(root, 0xa855f7, 0xe6194b, pulsers);

  // GLSL Blood-Moon Vampire Floor Aura
  const aura = createFloorAura(3.35, 0xa855f7, 0xe6194b);
  shaderUniforms.push(aura.uniforms);
  root.add(aura.mesh);

  // Shared Gothic Fortress Materials
  const darkStoneMat = new THREE.MeshStandardMaterial({ color: 0x26293d, roughness: 0.78, metalness: 0.15 });
  const mossyStoneMat = new THREE.MeshStandardMaterial({ color: 0x20323c, roughness: 0.82, metalness: 0.12 });
  const spireMat = new THREE.MeshStandardMaterial({ color: 0x161529, roughness: 0.62, metalness: 0.28 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x1c1d28, metalness: 0.88, roughness: 0.3 });
  const stainedGlassMat = new THREE.MeshStandardMaterial({
    color: 0xc084fc,
    emissive: 0x9333ea,
    emissiveIntensity: 0.9,
    roughness: 0.2,
  });
  const maskEmblemMat = new THREE.MeshStandardMaterial({
    color: 0xf4ece1,
    emissive: 0xe6194b,
    emissiveIntensity: 0.55,
    roughness: 0.35,
    metalness: 0.3,
  });
  pulsers.push({ mat: stainedGlassMat, base: 0.78, amp: 0.3, speed: 2.1, phase: 0.5 });
  pulsers.push({ mat: maskEmblemMat, base: 0.5, amp: 0.35, speed: 2.7, phase: 0 });

  // Upper Center Landmark: Dio's Gothic Vampire Throne & Hovering Stone Mask Relic
  const dais = new THREE.Group();
  dais.position.set(0, 0, -5.65);
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.34, 2.2), darkStoneMat);
  step1.position.y = 0.17;
  step1.receiveShadow = true;
  const step2 = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.34, 1.5), mossyStoneMat);
  step2.position.y = 0.51;
  const throneSeat = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.55, 1.0), darkStoneMat);
  throneSeat.position.y = 0.95;
  throneSeat.castShadow = true;
  const throneBack = new THREE.Mesh(new THREE.BoxGeometry(1.45, 2.2, 0.24), darkStoneMat);
  throneBack.position.set(0, 1.85, -0.4);
  throneBack.castShadow = true;
  const throneCushion = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 0.84), carpetMat);
  throneCushion.position.set(0, 1.25, 0.04);
  for (const sx of [-0.62, 0, 0.62]) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.55, 4), ironMat);
    spike.position.set(sx, 3.22, -0.4);
    dais.add(spike);
  }

  // Hovering Stone Mask Relic above the throne
  const stoneMask = new THREE.Group();
  stoneMask.position.set(0, 2.65, 0.28);
  const maskFace = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.64, 0.14), maskEmblemMat);
  const maskCrown = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.26, 4), goldTrimMat);
  maskCrown.position.y = 0.42;
  stoneMask.add(maskFace, maskCrown);
  dais.add(step1, step2, throneSeat, throneBack, throneCushion, stoneMask);
  root.add(dais);
  bobbers.push({ obj: stoneMask, baseY: 2.65, ampY: 0.16, speed: 2.2, phase: 0, spinY: 0.75 });

  // Twin Gothic Castle Spires & Cantilevered Stone Battlements at Upper Corners
  for (const side of [-1, 1] as const) {
    const tower = new THREE.Group();
    tower.position.set(side * 8.6, 0, -5.0);
    const towerBase = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.45, 4.8, 8), mossyStoneMat);
    towerBase.position.y = 2.4;
    towerBase.castShadow = true;
    const parapet = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.25, 0.55, 8), darkStoneMat);
    parapet.position.y = 4.95;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(1.32, 2.6, 8), spireMat);
    spire.position.y = 6.5;
    const lancet = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.15, 0.16), stainedGlassMat);
    lancet.position.set(-side * 1.05, 3.0, 0.58);
    lancet.rotation.y = -side * 0.52;
    // Secondary turret turretlet echoing the castle silhouette
    const subTurret = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 3.1, 7), darkStoneMat);
    subTurret.position.set(-side * 1.5, 1.55, -0.6);
    const subSpire = new THREE.Mesh(new THREE.ConeGeometry(0.68, 1.4, 7), spireMat);
    subSpire.position.set(-side * 1.5, 3.8, -0.6);
    tower.add(towerBase, parapet, spire, lancet, subTurret, subSpire);
    root.add(tower);
  }

  // Left & Right Gothic Stone Buttress Pillars with Glowing Lancet Windows
  for (const [px, pz] of [
    [-8.7, -1.6],
    [-8.7, 2.4],
    [8.7, -1.6],
    [8.7, 2.4],
  ] as [number, number][]) {
    const pillar = new THREE.Group();
    pillar.position.set(px, 0, pz);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(1.35, 4.4, 1.35), darkStoneMat);
    shaft.position.y = 2.2;
    shaft.castShadow = true;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.12, 1.1, 4), spireMat);
    cap.position.y = 4.95;
    cap.rotation.y = Math.PI / 4;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.4, 0.42), stainedGlassMat);
    glass.position.set(px < 0 ? 0.66 : -0.66, 2.4, 0);
    pillar.add(shaft, cap, glass);
    root.add(pillar);
  }

  // 4 Wrought-Iron Vampire Braziers with GLSL Violet-Crimson Fire (max 2 dynamic point lights!)
  const brazierCoords: [number, number][] = [
    [-6.8, -3.4],
    [-6.8, 3.4],
    [6.8, -3.4],
    [6.8, 3.4],
  ];
  brazierCoords.forEach(([bx, bz], i) => {
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.4, 1.15, 8), ironMat);
    stand.position.set(bx, 0.58, bz);
    stand.castShadow = true;
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.28, 0.48, 8), ironMat);
    bowl.position.set(bx, 1.3, bz);
    root.add(stand, bowl);

    const flame = createShaderFlame(bx, 1.48, bz, {
      scale: 1.32,
      outerColor: 0x7e22ce,
      midColor: 0xe6194b,
      coreColor: 0xfde68a,
      lightColor: 0xc084fc,
      lightIntensity: 5.5,
      lightDistance: 16,
      withLight: i === 0 || i === 3,
      phase: i * 1.6,
    });
    flames.push(flame);
    root.add(flame.group);
  });

  // GLSL Swirling Stormy Violet-Indigo Mist
  const mist = createMistLayer(36, 24, 0.24, 0x6b46c1, 0.24, 0.04, -0.025);
  shaderUniforms.push(mist.uniforms);
  root.add(mist.mesh);

  // Rising Crimson-Violet Vampire Embers
  const orbTex = makeSpriteTexture('ORB');
  textures.push(orbTex);
  const embers = createParticleSystem(
    isMobile ? 60 : 115,
    0xd946ef,
    0.32,
    { minX: -11.5, maxX: 11.5, minY: 0.2, maxY: 7.2, minZ: -7.5, maxZ: 7.5 },
    'RISE',
    orbTex,
    0.82,
  );
  particles.push(embers);
  root.add(embers.points);

  return h;
}

// ============================================================================
// 5. TRANSATLÁNTICO RUMBO A AMÉRICA (Burning 1889 Steamship at Sea · 1889)
// ============================================================================
function buildTransatlanticoAmerica(scene: THREE.Scene, isMobile: boolean): SceneHandles {
  const h = createEmptyHandles();
  const { root, flames, shaderUniforms, particles, pulsers, textures } = h;

  // Deep stormy Atlantic night sky + cool sea mist contrasting with blazing shipboard fire
  scene.background = new THREE.Color(0x061321);
  scene.fog = new THREE.FogExp2(0x0b1f33, 0.02);

  root.add(new THREE.HemisphereLight(0x4b7ba8, 0x1a120c, 0.95));
  root.add(new THREE.AmbientLight(0x28405a, 0.8));
  const moonLight = new THREE.DirectionalLight(0x93c5fd, 1.15);
  moonLight.position.set(-8, 16, -6);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(isMobile ? 512 : 1024, isMobile ? 512 : 1024);
  root.add(moonLight);

  // 1. Surrounding Deep Atlantic Ocean Plane (dark navy-teal water with sea foam waves)
  const oceanTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, hh) => {
      ctx.fillStyle = '#071c30';
      ctx.fillRect(0, 0, w, hh);
      for (let y = 0; y < hh; y += 24) {
        ctx.strokeStyle = y % 48 === 0 ? 'rgba(56, 148, 204, 0.24)' : 'rgba(14, 58, 92, 0.45)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 32) {
          const wy = y + Math.sin((x / w) * Math.PI * 4 + y * 0.1) * 5;
          if (x === 0) ctx.moveTo(x, wy);
          else ctx.lineTo(x, wy);
        }
        ctx.stroke();
      }
      // Subtle white-cyan sea foam crests
      for (let i = 0; i < 40; i++) {
        const fx = (i * 97) % w;
        const fy = (i * 149) % hh;
        ctx.fillStyle = 'rgba(186, 230, 253, 0.14)';
        ctx.fillRect(fx, fy, 18 + (i % 16), 2.5);
      }
    },
    6,
    4,
  );
  textures.push(oceanTex);

  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(42, 28),
    new THREE.MeshStandardMaterial({
      map: oceanTex,
      roughness: 0.28,
      metalness: 0.42,
    }),
  );
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = -0.35;
  ocean.receiveShadow = true;
  root.add(ocean);

  // 2. Elevated 1889 Steamship Teak Wooden Deck (clearly framed by ocean on both sides!)
  const deckTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, hh) => {
      ctx.fillStyle = '#5a3d24';
      ctx.fillRect(0, 0, w, hh);
      for (let y = 0; y < hh; y += 24) {
        const shade = ((y * 7) % 3) * 8;
        ctx.fillStyle = `rgb(${94 + shade}, ${64 + shade}, ${38 + shade})`;
        ctx.fillRect(0, y + 1, w, 22);
        ctx.strokeStyle = 'rgba(20, 12, 6, 0.72)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
        // Plank butt joints & brass rivets
        const jx = ((y * 19) % 240) + 40;
        ctx.beginPath();
        ctx.moveTo(jx, y);
        ctx.lineTo(jx, y + 24);
        ctx.stroke();
      }
      // Scorched blast marks near edges
      ctx.fillStyle = 'rgba(14, 8, 5, 0.28)';
      ctx.fillRect(0, 0, 48, hh);
      ctx.fillRect(w - 48, 0, 48, hh);
    },
    4,
    3,
  );
  const deckBump = makeCanvasTexture(
    256,
    256,
    (ctx, w, hh) => {
      ctx.fillStyle = '#a4a4a4';
      ctx.fillRect(0, 0, w, hh);
      ctx.fillStyle = '#202020';
      for (let y = 0; y < hh; y += 12) {
        ctx.fillRect(0, y, w, 2);
      }
    },
    4,
    3,
    false,
  );
  textures.push(deckTex, deckBump);

  const hullMat = new THREE.MeshStandardMaterial({ color: 0x1a2029, roughness: 0.6, metalness: 0.52 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a428, metalness: 0.9, roughness: 0.25 });
  const funnelRedMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.55, metalness: 0.25 });
  const woodRailMat = new THREE.MeshStandardMaterial({ color: 0x452b18, roughness: 0.8 });
  const whiteBoatMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c5, roughness: 0.7 });
  const coffinMat = new THREE.MeshStandardMaterial({ color: 0x16121b, roughness: 0.45, metalness: 0.35 });

  // Ship Hull Base + Teak Main Deck
  const hullBase = new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.42, 11.4), hullMat);
  hullBase.position.y = -0.21;
  hullBase.receiveShadow = true;
  const mainDeck = new THREE.Mesh(
    new THREE.BoxGeometry(15.8, 0.08, 10.6),
    new THREE.MeshStandardMaterial({
      map: deckTex,
      bumpMap: deckBump,
      bumpScale: 0.05,
      roughness: 0.78,
      metalness: 0.08,
    }),
  );
  mainDeck.position.y = 0.02;
  mainDeck.receiveShadow = true;
  root.add(hullBase, mainDeck);

  // Brass Gunwale Railings along Port & Starboard Sides
  for (const side of [-1, 1] as const) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.46, 10.8), woodRailMat);
    rail.position.set(side * 8.0, 0.26, 0);
    rail.castShadow = true;
    const brassStrip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 10.8), brassMat);
    brassStrip.position.set(side * 8.0, 0.52, 0);
    root.add(rail, brassStrip);

    // Iconic 1889 Paddle-Wheel Housing (matching the card art!)
    const paddleHousing = new THREE.Mesh(
      new THREE.CylinderGeometry(1.75, 1.75, 0.9, 16, 1, false, 0, Math.PI),
      hullMat,
    );
    paddleHousing.rotation.z = Math.PI / 2;
    paddleHousing.rotation.y = Math.PI / 2;
    paddleHousing.position.set(side * 8.55, 0.15, 0.4);
    paddleHousing.castShadow = true;
    const paddleTrim = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.2, 3.2), brassMat);
    paddleTrim.position.set(side * 8.55, 0.45, 0.4);
    root.add(paddleHousing, paddleTrim);

    // Suspended White Lifeboat on Davits
    const lifeboat = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.28, 2.3, 8), whiteBoatMat);
    lifeboat.rotation.x = Math.PI / 2;
    lifeboat.position.set(side * 8.3, 0.85, -3.4);
    root.add(lifeboat);
  }

  addDuelZoneFrame(root, 0x38bdf8, 0xf97316, pulsers);

  // GLSL Ocean-Fire Contrast Floor Aura
  const aura = createFloorAura(3.25, 0x38bdf8, 0xf97316);
  shaderUniforms.push(aura.uniforms);
  root.add(aura.mesh);

  // Upper Center Landmark: Iconic Red-and-Black Steamship Smokestack + DIO's Coffin on Deck!
  const bridgeGroup = new THREE.Group();
  bridgeGroup.position.set(0, 0, -5.55);

  const funnelBase = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.55, 1.9), hullMat);
  funnelBase.position.y = 0.28;
  funnelBase.castShadow = true;
  const funnelLower = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.96, 1.8, 16), funnelRedMat);
  funnelLower.position.set(-0.95, 1.4, -0.15);
  funnelLower.castShadow = true;
  const funnelTop = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.86, 0.85, 16), hullMat);
  funnelTop.position.set(-0.95, 2.7, -0.15);
  const funnelRing = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.06, 8, 16), brassMat);
  funnelRing.rotation.x = Math.PI / 2;
  funnelRing.position.set(-0.95, 2.28, -0.15);

  // DIO's Black-and-Gold Coffin ("Ataúd de DIO") on the upper deck beside the funnel!
  const coffinBody = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.52, 0.78), coffinMat);
  coffinBody.position.set(1.0, 0.82, 0.1);
  coffinBody.castShadow = true;
  const coffinTrim = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.82), brassMat);
  coffinTrim.position.set(1.0, 1.09, 0.1);
  bridgeGroup.add(funnelBase, funnelLower, funnelTop, funnelRing, coffinBody, coffinTrim);
  root.add(bridgeGroup);

  // Tall Wooden Masts at Upper Left & Upper Right with Brass Yardarms
  for (const side of [-1, 1] as const) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 5.4, 10), woodRailMat);
    mast.position.set(side * 7.6, 2.7, -4.6);
    mast.castShadow = true;
    const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.2, 8), woodRailMat);
    yard.rotation.z = Math.PI / 2;
    yard.position.set(side * 7.6, 4.1, -4.6);
    root.add(mast, yard);
  }

  // Blazing Shipboard Fires along the Deck Breaches & Smokestack (max 2 dynamic point lights!)
  const fireSpots: [number, number, number, number][] = [
    [-6.9, 0.15, -3.1, 1.45],
    [7.0, 0.15, -2.9, 1.35],
    [-6.8, 0.15, 3.2, 1.4],
    [6.9, 0.15, 3.1, 1.48],
    [-0.95, 3.05, -5.7, 1.25], // Smokestack ablaze!
  ];
  fireSpots.forEach(([fx, fy, fz, sc], i) => {
    const flame = createShaderFlame(fx, fy, fz, {
      scale: sc,
      outerColor: 0xd93800,
      midColor: 0xff8c1a,
      coreColor: 0xfff5cc,
      lightColor: 0xff7b24,
      lightIntensity: 5.8,
      lightDistance: 17,
      withLight: i === 0 || i === 3,
      phase: i * 1.35,
    });
    flames.push(flame);
    root.add(flame.group);
  });

  // GLSL Swirling Sea Spray & Ship Smoke Mist
  const mist = createMistLayer(38, 24, 0.25, 0x3b5978, 0.22, -0.055, 0.02);
  shaderUniforms.push(mist.uniforms);
  root.add(mist.mesh);

  // Rising Fiery Shipboard Embers Drifting Over the Dark Atlantic
  const orbTex = makeSpriteTexture('ORB');
  textures.push(orbTex);
  const embers = createParticleSystem(
    isMobile ? 65 : 125,
    0xff8a33,
    0.34,
    { minX: -11.5, maxX: 11.5, minY: 0.2, maxY: 7.4, minZ: -7.5, maxZ: 7.5 },
    'RISE',
    orbTex,
    0.85,
  );
  particles.push(embers);
  root.add(embers.points);

  return h;
}

// =============================================================================
// ARENA 6: NUEVA YORK (1938 Golden-Hour Manhattan Avenue, Waterfront & Skyline)
// =============================================================================
function buildNuevaYork(scene: THREE.Scene, isMobile: boolean): SceneHandles {
  const h = createEmptyHandles();
  const { root } = h;

  // Warm 1938 late-afternoon golden-hour steel-blue sky & soft amber haze
  scene.background = new THREE.Color(0x2a4566);
  scene.fog = new THREE.FogExp2(0x3a4a5e, 0.017);

  // Lighting: golden-hour sunset sun + hemisphere sky bounce + 1 dynamic warm city glow
  const hemi = new THREE.HemisphereLight(0xffd6a0, 0x263244, 1.08);
  root.add(hemi);

  const sunLight = new THREE.DirectionalLight(0xffb563, 2.35);
  sunLight.position.set(-14, 17, 6);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(isMobile ? 512 : 1024, isMobile ? 512 : 1024);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 42;
  sunLight.shadow.camera.left = -15;
  sunLight.shadow.camera.right = 15;
  sunLight.shadow.camera.top = 13;
  sunLight.shadow.camera.bottom = -13;
  sunLight.shadow.bias = -0.0005;
  root.add(sunLight);

  const cityGlow = new THREE.PointLight(0xffaa44, 1.8, 22, 1.4);
  cityGlow.position.set(0, 5.2, -2.0);
  root.add(cityGlow);

  // Procedural 1938 Manhattan Asphalt Avenue texture with crosswalks & yellow center lines
  const roadTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h2) => {
      ctx.fillStyle = '#2d3138';
      ctx.fillRect(0, 0, w, h2);
      // Subtle asphalt grain
      for (let i = 0; i < 4200; i++) {
        const rx = (Math.sin(i * 19.3) * 0.5 + 0.5) * w;
        const ry = (Math.cos(i * 31.7) * 0.5 + 0.5) * h2;
        const lum = 36 + (i % 24);
        ctx.fillStyle = `rgb(${lum},${lum + 2},${lum + 6})`;
        ctx.fillRect(rx, ry, 2, 2);
      }
      // Subtle warm golden-hour sheen across road
      const grad = ctx.createLinearGradient(0, 0, w, h2);
      grad.addColorStop(0, 'rgba(255, 178, 92, 0.08)');
      grad.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
      grad.addColorStop(1, 'rgba(30, 50, 80, 0.12)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h2);

      // Double faded yellow center road lines (horizontal avenue)
      ctx.fillStyle = 'rgba(245, 188, 56, 0.62)';
      ctx.fillRect(0, h2 * 0.5 - 6, w, 4);
      ctx.fillRect(0, h2 * 0.5 + 2, w, 4);

      // Crisp pedestrian crosswalk stripes on left & right sides
      ctx.fillStyle = 'rgba(235, 230, 215, 0.58)';
      for (let y = 36; y < h2 - 36; y += 34) {
        ctx.fillRect(18, y, 42, 16);
        ctx.fillRect(w - 60, y, 42, 16);
      }
    },
    1,
    1,
  );
  h.textures.push(roadTex);

  // Concrete sidewalk paving texture
  const sidewalkTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h2) => {
      ctx.fillStyle = '#7e7a72';
      ctx.fillRect(0, 0, w, h2);
      ctx.strokeStyle = 'rgba(42, 40, 36, 0.45)';
      ctx.lineWidth = 3;
      for (let x = 0; x <= w; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h2);
        ctx.stroke();
      }
      for (let y = 0; y <= h2; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    },
    4,
    3,
  );
  h.textures.push(sidewalkTex);

  // Art Deco brick / limestone facade texture with glowing golden windows
  const facadeTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h2) => {
      ctx.fillStyle = '#7c4c3a';
      ctx.fillRect(0, 0, w, h2);
      // Horizontal limestone bands
      ctx.fillStyle = '#a88a72';
      for (let y = 0; y < h2; y += 64) {
        ctx.fillRect(0, y, w, 6);
      }
      // Grid of Art Deco windows (some warmly lit, some dark reflective)
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 4; col++) {
          const lit = (row * 7 + col * 11) % 3 !== 0;
          ctx.fillStyle = lit ? '#ffcf78' : '#2a374a';
          ctx.fillRect(14 + col * 60, 14 + row * 64, 34, 40);
          ctx.strokeStyle = '#3b241c';
          ctx.lineWidth = 3;
          ctx.strokeRect(14 + col * 60, 14 + row * 64, 34, 40);
        }
      }
    },
    1,
    1,
  );
  h.textures.push(facadeTex);

  // East River teal-green water texture (matching the official Nueva York card artwork!)
  const riverTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h2) => {
      ctx.fillStyle = '#265c59';
      ctx.fillRect(0, 0, w, h2);
      for (let y = 0; y < h2; y += 10) {
        ctx.fillStyle = y % 20 === 0 ? 'rgba(255, 200, 120, 0.18)' : 'rgba(18, 48, 48, 0.35)';
        ctx.fillRect(0, y, w, 4);
      }
    },
    5,
    2,
  );
  h.textures.push(riverTex);

  // Main central Manhattan Avenue roadbed
  const roadMat = new THREE.MeshStandardMaterial({
    map: roadTex,
    roughness: 0.84,
    metalness: 0.08,
  });
  const roadMesh = new THREE.Mesh(new THREE.PlaneGeometry(14.6, 11.4), roadMat);
  roadMesh.rotation.x = -Math.PI / 2;
  roadMesh.receiveShadow = true;
  root.add(roadMesh);

  // Sidewalks framing left, right, and foreground
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: sidewalkTex,
    roughness: 0.88,
    metalness: 0.05,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0x9c968b,
    roughness: 0.82,
    metalness: 0.06,
  });

  // Left & Right sidewalks
  for (const side of [-1, 1]) {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.24, 15.0), sidewalkMat);
    sw.position.set(side * 9.8, 0.08, 0.6);
    sw.receiveShadow = true;
    root.add(sw);

    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 15.0), curbMat);
    curb.position.set(side * 7.05, 0.1, 0.6);
    curb.receiveShadow = true;
    root.add(curb);
  }

  // Foreground sidewalk strip
  const southWalk = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.24, 3.6), sidewalkMat);
  southWalk.position.set(0, 0.08, 7.3);
  southWalk.receiveShadow = true;
  root.add(southWalk);

  // North waterfront promenade seawall + East River water
  const seawall = new THREE.Mesh(new THREE.BoxGeometry(26, 0.34, 1.0), curbMat);
  seawall.position.set(0, 0.14, -5.85);
  seawall.castShadow = true;
  seawall.receiveShadow = true;
  root.add(seawall);

  // Waterfront wooden bollards along the seawall
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0x4b3b2e, roughness: 0.85 });
  const bollardGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.45, 8);
  for (let bx = -10; bx <= 10; bx += 2.5) {
    const bollard = new THREE.Mesh(bollardGeo, bollardMat);
    bollard.position.set(bx, 0.42, -6.15);
    bollard.castShadow = true;
    root.add(bollard);
  }

  const riverMat = new THREE.MeshStandardMaterial({
    map: riverTex,
    roughness: 0.32,
    metalness: 0.28,
  });
  const riverPlane = new THREE.Mesh(new THREE.PlaneGeometry(34, 10), riverMat);
  riverPlane.rotation.x = -Math.PI / 2;
  riverPlane.position.set(0, -0.35, -11.0);
  root.add(riverPlane);

  // GLSL subtle golden-hour waterfront mist drifting across the East River
  const riverMist = createMistLayer(34, 10, 0.1, 0xffc88a, 0.14, 0.04, 0.01);
  riverMist.mesh.position.set(0, 0.05, -9.8);
  h.shaderUniforms.push(riverMist.uniforms);
  root.add(riverMist.mesh);

  // Distant 1938 Manhattan Art Deco Skyline across the East River (north horizon)
  const skylineColors = [0xa86c52, 0xc7a37d, 0x8a5847, 0xb88b68, 0x916450];
  const skylineSpecs: Array<{ x: number; w: number; d: number; h: number; spire?: boolean }> = [
    { x: -11.5, w: 1.9, d: 1.6, h: 3.4 },
    { x: -9.2, w: 1.7, d: 1.6, h: 4.9, spire: true },
    { x: -7.1, w: 2.0, d: 1.5, h: 3.2 },
    { x: -4.8, w: 1.8, d: 1.6, h: 4.1 },
    { x: -2.6, w: 2.1, d: 1.6, h: 5.5, spire: true },
    { x: -0.2, w: 1.9, d: 1.5, h: 3.6 },
    { x: 2.1, w: 2.0, d: 1.6, h: 4.6 },
    { x: 4.5, w: 1.8, d: 1.5, h: 3.3 },
    { x: 6.8, w: 2.1, d: 1.6, h: 5.2, spire: true },
    { x: 9.2, w: 1.8, d: 1.6, h: 3.8 },
    { x: 11.4, w: 1.9, d: 1.6, h: 3.1 },
  ];
  const spireMat = new THREE.MeshStandardMaterial({
    color: 0xd9c7a3,
    roughness: 0.35,
    metalness: 0.65,
  });

  skylineSpecs.forEach((b, idx) => {
    const mat = new THREE.MeshStandardMaterial({
      map: facadeTex,
      color: skylineColors[idx % skylineColors.length],
      roughness: 0.72,
      metalness: 0.12,
    });
    const tower = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), mat);
    tower.position.set(b.x, b.h / 2 - 0.3, -12.6);
    root.add(tower);

    // Art Deco stepped crown + spire
    if (b.spire) {
      const crown = new THREE.Mesh(
        new THREE.BoxGeometry(b.w * 0.62, 0.75, b.d * 0.62),
        spireMat,
      );
      crown.position.set(b.x, b.h + 0.05, -12.6);
      root.add(crown);

      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.35, 6), spireMat);
      spire.position.set(b.x, b.h + 1.05, -12.6);
      root.add(spire);
    }
  });

  // Brooklyn Bridge Stone Pylon & Suspension Cables framing the upper-right waterfront
  const bridgeStoneMat = new THREE.MeshStandardMaterial({
    color: 0x9b8e7e,
    roughness: 0.88,
    metalness: 0.05,
  });
  const pylonGroup = new THREE.Group();
  pylonGroup.position.set(9.4, 0, -7.8);
  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.7, 5.2, 1.1), bridgeStoneMat);
  leftLeg.position.set(-0.9, 2.5, 0);
  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.7, 5.2, 1.1), bridgeStoneMat);
  rightLeg.position.set(0.9, 2.5, 0);
  const centerLeg = new THREE.Mesh(new THREE.BoxGeometry(0.55, 5.2, 1.1), bridgeStoneMat);
  centerLeg.position.set(0, 2.5, 0);
  const topCornice = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.7, 1.25), bridgeStoneMat);
  topCornice.position.set(0, 5.1, 0);
  pylonGroup.add(leftLeg, rightLeg, centerLeg, topCornice);
  root.add(pylonGroup);

  // Suspension cables sweeping from the bridge pylon
  const cableMat = new THREE.MeshStandardMaterial({
    color: 0x505a66,
    roughness: 0.45,
    metalness: 0.7,
  });
  for (const zOff of [-0.35, 0.35]) {
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 7.5, 6), cableMat);
    cable.position.set(6.4, 3.2, -7.8 + zOff);
    cable.rotation.z = Math.PI / 3.1;
    root.add(cable);
  }

  // Flanking 1938 Manhattan Brownstones & Diner Awning on Left & Right sidewalks
  const buildingConfigs = [
    { x: -10.1, z: -2.8, w: 3.4, d: 3.8, h: 4.2, color: 0x9d533f, awning: true },
    { x: -10.3, z: 2.1, w: 3.4, d: 4.2, h: 3.5, color: 0xb68b67, awning: false },
    { x: 10.1, z: -2.6, w: 3.4, d: 3.8, h: 3.9, color: 0xb47f5d, awning: false },
    { x: 10.3, z: 2.3, w: 3.4, d: 4.2, h: 4.5, color: 0x8f4c3a, awning: true },
  ];
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x454341, roughness: 0.9 });
  const waterTowerWoodMat = new THREE.MeshStandardMaterial({ color: 0x6b4b32, roughness: 0.85 });
  const awningMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.65 });

  buildingConfigs.forEach((b) => {
    const bMat = new THREE.MeshStandardMaterial({
      map: facadeTex,
      color: b.color,
      roughness: 0.75,
      metalness: 0.08,
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), bMat);
    body.position.set(b.x, b.h / 2 + 0.15, b.z);
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);

    // Rooftop parapet trim
    const roof = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.16, 0.24, b.d + 0.16), roofMat);
    roof.position.set(b.x, b.h + 0.22, b.z);
    root.add(roof);

    // Iconic NYC wooden rooftop water tower on taller buildings
    if (b.h >= 4.0) {
      const wtGroup = new THREE.Group();
      wtGroup.position.set(b.x + (b.x < 0 ? 0.5 : -0.5), b.h + 0.34, b.z - 0.5);
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.45, 0.95, 10),
        waterTowerWoodMat,
      );
      barrel.position.y = 0.75;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.4, 10), roofMat);
      cap.position.y = 1.42;
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 0.35, 6), cableMat);
      stand.position.y = 0.18;
      wtGroup.add(stand, barrel, cap);
      root.add(wtGroup);
    }

    // Manhattan restaurant/cafe awning (homage to Joseph vs Straizo diner!)
    if (b.awning) {
      const sideSign = b.x < 0 ? 1 : -1;
      const awning = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.18, 2.2), awningMat);
      awning.position.set(b.x + sideSign * (b.w / 2 + 0.42), 1.45, b.z);
      awning.rotation.z = sideSign * -0.32;
      awning.castShadow = true;
      root.add(awning);
    }
  });

  // 1938 Yellow Checker Cabs (2 iconic cabs — one parked, one cruising along the north lane)
  const buildYellowCab = () => {
    const cab = new THREE.Group();
    const yellowMat = new THREE.MeshStandardMaterial({
      color: 0xf5b700,
      roughness: 0.32,
      metalness: 0.35,
    });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.55 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x3b5978,
      roughness: 0.18,
      metalness: 0.6,
    });
    const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfff0b3 });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.42, 0.86), yellowMat);
    chassis.position.y = 0.32;
    chassis.castShadow = true;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.38, 0.76), yellowMat);
    cabin.position.set(-0.1, 0.68, 0);
    cabin.castShadow = true;
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.24, 0.72), glassMat);
    windshield.position.set(-0.1, 0.69, 0);
    const roofSign = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.34), headlightMat);
    roofSign.position.set(-0.08, 0.92, 0);

    // 4 wheels
    const wheelGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.12, 10);
    for (const [wx, wz] of [
      [-0.55, 0.43],
      [0.55, 0.43],
      [-0.55, -0.43],
      [0.55, -0.43],
    ] as [number, number][]) {
      const wheel = new THREE.Mesh(wheelGeo, darkMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(wx, 0.18, wz);
      cab.add(wheel);
    }

    // Warm headlights
    for (const hz of [-0.26, 0.26]) {
      const hl = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), headlightMat);
      hl.position.set(0.88, 0.34, hz);
      cab.add(hl);
    }

    cab.add(chassis, cabin, windshield, roofSign);
    return cab;
  };

  // Parked Yellow Cab near bottom-left curb
  const parkedCab = buildYellowCab();
  parkedCab.position.set(-6.05, 0, 3.8);
  parkedCab.rotation.y = Math.PI / 2;
  root.add(parkedCab);

  // Second Yellow Cab idling by the north waterfront lane
  const northCab = buildYellowCab();
  northCab.position.set(-4.2, 0, -4.95);
  root.add(northCab);
  h.bobbers.push({ obj: northCab, baseY: 0, ampY: 0.015, speed: 6.5, phase: 0.2 });

  // Classic NYC Cast-Iron Streetlamps + Red Fire Hydrants on the sidewalks
  const lampPostMat = new THREE.MeshStandardMaterial({
    color: 0x263238,
    roughness: 0.45,
    metalness: 0.72,
  });
  const lampGlobeMat = new THREE.MeshBasicMaterial({ color: 0xffe09a });
  const hydrantMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 });

  for (const [lx, lz] of [
    [-7.35, -3.6],
    [-7.35, 3.4],
    [7.35, -3.6],
    [7.35, 3.4],
  ] as [number, number][]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 2.6, 8), lampPostMat);
    post.position.set(lx, 1.4, lz);
    post.castShadow = true;
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 10), lampGlobeMat);
    globe.position.set(lx, 2.75, lz);
    root.add(post, globe);
  }

  for (const [hx, hz] of [
    [-7.4, 0.3],
    [7.4, -0.4],
  ] as [number, number][]) {
    const hydrant = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.48, 8), hydrantMat);
    hydrant.position.set(hx, 0.44, hz);
    hydrant.castShadow = true;
    root.add(hydrant);
  }

  // Art Deco Brass Duel Zone Frame & warm golden-hour floor aura
  addDuelZoneFrame(root, 0xf59e0b, 0xffd58a, h.pulsers);
  const aura = createFloorAura(3.9, 0xf59e0b, 0x38bdf8);
  aura.mesh.position.y = 0.028;
  root.add(aura.mesh);
  h.shaderUniforms.push(aura.uniforms);

  // Subtle NYC manhole steam wisps + golden-hour sunlight dust motes
  const orbTex = makeSpriteTexture('ORB');
  h.textures.push(orbTex);
  const cityMotes = createParticleSystem(
    isMobile ? 28 : 54,
    0xffd58a,
    0.3,
    { minX: -8.5, maxX: 8.5, minY: 0.25, maxY: 4.5, minZ: -6.2, maxZ: 5.8 },
    'RISE',
    orbTex,
    0.55,
  );
  h.particles.push(cityMotes);
  root.add(cityMotes.points);

  return h;
}

// =============================================================================
// ARENA 7: MÉXICO (1938 Scorching Mexican Desert, Cacti, Sandstone Mesas & Well)
// =============================================================================
function buildMexicoDesert(scene: THREE.Scene, isMobile: boolean): SceneHandles {
  const h = createEmptyHandles();
  const { root } = h;

  // Bright sun-bleached Mexican desert afternoon sky & warm dusty ochre horizon
  scene.background = new THREE.Color(0xcfb892);
  scene.fog = new THREE.FogExp2(0xd6be96, 0.015);

  // Scorching high-noon desert sunlight + warm sand ground bounce
  const hemi = new THREE.HemisphereLight(0xfff4d9, 0x9c7044, 1.25);
  root.add(hemi);

  const noonSun = new THREE.DirectionalLight(0xfff0c2, 2.55);
  noonSun.position.set(10, 20, 7);
  noonSun.castShadow = true;
  noonSun.shadow.mapSize.set(isMobile ? 512 : 1024, isMobile ? 512 : 1024);
  noonSun.shadow.camera.near = 2;
  noonSun.shadow.camera.far = 45;
  noonSun.shadow.camera.left = -15;
  noonSun.shadow.camera.right = 15;
  noonSun.shadow.camera.top = 13;
  noonSun.shadow.camera.bottom = -13;
  noonSun.shadow.bias = -0.0005;
  root.add(noonSun);

  // Procedural sun-baked Mexican desert sand, cracked dry earth & wind ripples
  const desertTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h2) => {
      ctx.fillStyle = '#cfa97a';
      ctx.fillRect(0, 0, w, h2);

      // Subtle wind-swept sand dunes & warm ochre variation
      for (let y = 0; y < h2; y += 6) {
        const wave = Math.sin(y * 0.06) * 14;
        ctx.fillStyle = y % 12 === 0 ? 'rgba(235, 205, 160, 0.25)' : 'rgba(155, 108, 62, 0.16)';
        ctx.fillRect(0, y, w, 3 + (wave > 0 ? 1 : 0));
      }

      // Fine desert sand & pebble speckle
      for (let i = 0; i < 4800; i++) {
        const rx = (Math.sin(i * 17.7) * 0.5 + 0.5) * w;
        const ry = (Math.cos(i * 29.3) * 0.5 + 0.5) * h2;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(118, 78, 42, 0.32)' : 'rgba(248, 228, 192, 0.28)';
        ctx.fillRect(rx, ry, 2, 2);
      }

      // Cracked sun-baked clay lines
      ctx.strokeStyle = 'rgba(110, 74, 40, 0.24)';
      ctx.lineWidth = 1.5;
      for (let c = 0; c < 18; c++) {
        const sx = ((c * 97) % w);
        const sy = ((c * 131) % h2);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + 28, sy + 14);
        ctx.lineTo(sx + 52, sy + 6);
        ctx.stroke();
      }
    },
    3,
    3,
  );
  h.textures.push(desertTex);

  // Sandstone stratified mesa rock texture
  const mesaTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h2) => {
      ctx.fillStyle = '#b6784c';
      ctx.fillRect(0, 0, w, h2);
      const bands = ['#c88f62', '#9e623d', '#d6a476', '#8d5333', '#bf8254'];
      for (let y = 0; y < h2; y += 22) {
        ctx.fillStyle = bands[(y / 22) % bands.length]!;
        ctx.fillRect(0, y, w, 16);
      }
    },
    2,
    1,
  );
  h.textures.push(mesaTex);

  // Main desert floor expanse
  const desertMat = new THREE.MeshStandardMaterial({
    map: desertTex,
    roughness: 0.94,
    metalness: 0.02,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(42, 34), desertMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  // Low sun-baked sandstone rock slabs & desert ridges around the outer perimeter
  const mesaMat = new THREE.MeshStandardMaterial({
    map: mesaTex,
    roughness: 0.9,
    metalness: 0.04,
  });
  const boulderMat = new THREE.MeshStandardMaterial({
    color: 0xa67349,
    roughness: 0.92,
    metalness: 0.03,
  });

  // Distant stepped red-ochre Mesas along the north horizon
  const mesaSpecs: Array<[number, number, number, number, number]> = [
    [-11.5, -10.8, 5.2, 2.8, 3.6],
    [-4.8, -11.6, 6.2, 2.2, 3.2],
    [3.5, -11.4, 5.8, 3.1, 3.5],
    [11.2, -10.6, 5.5, 2.6, 3.6],
  ];
  for (const [mx, mz, mw, mh, md] of mesaSpecs) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(mw, mh, md), mesaMat);
    base.position.set(mx, mh / 2 - 0.1, mz);
    base.castShadow = true;
    base.receiveShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(mw * 0.72, mh * 0.45, md * 0.72), mesaMat);
    cap.position.set(mx, mh + mh * 0.2, mz);
    cap.castShadow = true;
    root.add(base, cap);
  }

  // Ancient Mexican Ruins & Sunlit Stone Well (homage to Santana's bunker well!)
  const ruinStoneMat = new THREE.MeshStandardMaterial({
    color: 0x9b8c74,
    roughness: 0.88,
    metalness: 0.05,
  });
  // Stone well on upper-right flank
  const wellGroup = new THREE.Group();
  wellGroup.position.set(8.3, 0, -4.6);
  const wellRing = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.85, 12, 1, true), ruinStoneMat);
  wellRing.position.y = 0.42;
  wellRing.castShadow = true;
  wellRing.receiveShadow = true;
  const wellRim = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.14, 8, 16), ruinStoneMat);
  wellRim.rotation.x = Math.PI / 2;
  wellRim.position.y = 0.86;
  const wellInterior = new THREE.Mesh(
    new THREE.CylinderGeometry(0.84, 0.84, 0.1, 12),
    new THREE.MeshBasicMaterial({ color: 0x1b1712 }),
  );
  wellInterior.position.y = 0.12;
  wellGroup.add(wellRing, wellRim, wellInterior);
  root.add(wellGroup);

  // Weathered Aztec carved monolith pillars on upper-left flank
  for (const [rx, rz, rh] of [
    [-8.6, -5.2, 2.6],
    [-10.1, -4.4, 1.9],
  ] as [number, number, number][]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.85, rh, 0.85), ruinStoneMat);
    pillar.position.set(rx, rh / 2, rz);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    root.add(pillar);
  }

  // Organ-Pipe & Saguaro Cacti (matching the iconic left-side organ-pipe cactus on México.png!)
  const cactusMat = new THREE.MeshStandardMaterial({
    color: 0x3b6e38,
    roughness: 0.78,
    metalness: 0.04,
  });
  const pricklyMat = new THREE.MeshStandardMaterial({
    color: 0x4b7d42,
    roughness: 0.82,
  });

  const buildSaguaro = (x: number, z: number, scale: number, rotY: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    g.scale.setScalar(scale);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 2.8, 8), cactusMat);
    trunk.position.y = 1.4;
    trunk.castShadow = true;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), cactusMat);
    cap.position.y = 2.8;

    // Left arm
    const armL1 = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.75, 7), cactusMat);
    armL1.rotation.z = Math.PI / 2;
    armL1.position.set(-0.42, 1.35, 0);
    const armL2 = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 1.05, 7), cactusMat);
    armL2.position.set(-0.76, 1.82, 0);
    armL2.castShadow = true;

    // Right arm
    const armR1 = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.65, 7), cactusMat);
    armR1.rotation.z = Math.PI / 2;
    armR1.position.set(0.38, 1.65, 0);
    const armR2 = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.9, 7), cactusMat);
    armR2.position.set(0.68, 2.05, 0);
    armR2.castShadow = true;

    g.add(trunk, cap, armL1, armL2, armR1, armR2);
    return g;
  };

  // Multi-stem Organ-Pipe Cactus cluster (lower-left & upper-left)
  const buildOrganPipeCactus = (x: number, z: number, scale: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.scale.setScalar(scale);
    const stems: Array<[number, number, number, number, number]> = [
      [0, 0, 2.9, 0.04, 0.02],
      [-0.38, 0.15, 2.5, -0.18, 0.08],
      [0.36, -0.1, 2.4, 0.16, -0.06],
      [-0.22, -0.35, 2.1, -0.1, -0.16],
      [0.25, 0.34, 2.2, 0.12, 0.16],
    ];
    for (const [sx, sz, sh, rz, rx] of stems) {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, sh, 7), cactusMat);
      stem.position.set(sx, sh / 2, sz);
      stem.rotation.set(rx, 0, rz);
      stem.castShadow = true;
      g.add(stem);
    }
    return g;
  };

  const organ1 = buildOrganPipeCactus(-8.4, 2.4, 1.15);
  root.add(organ1);
  h.swayers.push({ obj: organ1, ampZ: 0.022, speed: 1.35, phase: 0.3 });

  const saguaroSpecs: Array<[number, number, number, number]> = [
    [-8.9, -1.6, 1.05, 0.4],
    [8.7, -0.9, 1.1, 2.1],
    [8.4, 3.1, 0.95, -0.8],
    [-6.6, -5.8, 0.85, 1.2],
  ];
  saguaroSpecs.forEach(([cx, cz, sc, ry], i) => {
    const c = buildSaguaro(cx, cz, sc, ry);
    root.add(c);
    h.swayers.push({ obj: c, ampZ: 0.018, speed: 1.1 + i * 0.15, phase: i * 1.1 });
  });

  // Desert rocks, prickly-pear scrub & dry boulders framing the edges
  for (const [bx, bz, bs] of [
    [-7.6, 0.2, 0.55],
    [-9.4, 4.1, 0.72],
    [7.7, 1.4, 0.62],
    [9.6, -2.8, 0.75],
    [2.8, -6.1, 0.5],
    [-2.5, -6.2, 0.58],
  ] as [number, number, number][]) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(bs, 0), boulderMat);
    rock.position.set(bx, bs * 0.42, bz);
    rock.scale.set(1.25, 0.65, 1.0);
    rock.castShadow = true;
    rock.receiveShadow = true;
    root.add(rock);

    const scrub = new THREE.Mesh(new THREE.DodecahedronGeometry(bs * 0.48, 0), pricklyMat);
    scrub.position.set(bx + bs * 0.85, bs * 0.25, bz + 0.2);
    scrub.scale.set(1.1, 0.7, 1.1);
    root.add(scrub);
  }

  // Sun-bleached Desert Duel Zone Frame & Solar Heat-Shimmer Floor Aura
  addDuelZoneFrame(root, 0xeab308, 0xfef08a, h.pulsers);
  const aura = createFloorAura(3.9, 0xf59e0b, 0xfde047);
  aura.mesh.position.y = 0.028;
  root.add(aura.mesh);
  h.shaderUniforms.push(aura.uniforms);

  // GLSL Swirling Desert Dust Haze
  const dustMist = createMistLayer(38, 24, 0.18, 0xe5c48c, 0.16, 0.065, 0.012);
  h.shaderUniforms.push(dustMist.uniforms);
  root.add(dustMist.mesh);

  // Wind-blown golden desert sand motes
  const orbTex = makeSpriteTexture('ORB');
  h.textures.push(orbTex);
  const sandMotes = createParticleSystem(
    isMobile ? 32 : 64,
    0xf5d69b,
    0.26,
    { minX: -10.5, maxX: 10.5, minY: 0.15, maxY: 3.8, minZ: -7.5, maxZ: 6.5 },
    'SAND',
    orbTex,
    0.45,
  );
  h.particles.push(sandMotes);
  root.add(sandMotes.points);

  return h;
}

// =============================================================================
// ARENA 8: ROMA (Sunlit Roman Colosseum Arena, Travertine Arches, Fountain & Cypresses)
// =============================================================================
function buildRomaColosseum(scene: THREE.Scene, isMobile: boolean): SceneHandles {
  const h = createEmptyHandles();
  const { root } = h;

  // Bright sunlit Italian Mediterranean afternoon sky
  scene.background = new THREE.Color(0x6da6d8);
  scene.fog = new THREE.FogExp2(0x98bdd9, 0.012);

  // Mediterranean sunlight + travertine marble bounce
  const hemi = new THREE.HemisphereLight(0xd9ecff, 0x8f7a5e, 1.2);
  root.add(hemi);

  const sunLight = new THREE.DirectionalLight(0xffe9bf, 2.4);
  sunLight.position.set(-11, 19, 8);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(isMobile ? 512 : 1024, isMobile ? 512 : 1024);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 46;
  sunLight.shadow.camera.left = -16;
  sunLight.shadow.camera.right = 16;
  sunLight.shadow.camera.top = 14;
  sunLight.shadow.camera.bottom = -14;
  sunLight.shadow.bias = -0.0005;
  root.add(sunLight);

  // Procedural Colosseum Arena Sand & Travertine Stone Mosaic Ring
  const arenaFloorTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h2) => {
      ctx.fillStyle = '#d8c39e';
      ctx.fillRect(0, 0, w, h2);

      // Subtle arena sand grain & chariot/footstep rings
      for (let i = 0; i < 4200; i++) {
        const rx = (Math.sin(i * 23.1) * 0.5 + 0.5) * w;
        const ry = (Math.cos(i * 37.9) * 0.5 + 0.5) * h2;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(155, 130, 96, 0.25)' : 'rgba(250, 240, 218, 0.28)';
        ctx.fillRect(rx, ry, 2, 2);
      }

      // Concentric Roman arena hypogeum mosaic rings
      ctx.strokeStyle = 'rgba(140, 108, 72, 0.35)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(w / 2, h2 / 2, w * 0.44, h2 * 0.41, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(180, 146, 98, 0.28)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(w / 2, h2 / 2, w * 0.32, h2 * 0.29, 0, 0, Math.PI * 2);
      ctx.stroke();
    },
    1,
    1,
  );
  h.textures.push(arenaFloorTex);

  // Roman Travertine Stone Arch Wall texture
  const travertineTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h2) => {
      ctx.fillStyle = '#d5c1a0';
      ctx.fillRect(0, 0, w, h2);
      // Stone block courses
      ctx.strokeStyle = 'rgba(110, 92, 68, 0.4)';
      ctx.lineWidth = 2;
      for (let y = 0; y < h2; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      // Dark Colosseum arch recesses (2 rows)
      ctx.fillStyle = '#3b3025';
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 4; col++) {
          const ax = col * 64 + 14;
          const ay = row * 124 + 26;
          ctx.fillRect(ax, ay + 16, 36, 68);
          ctx.beginPath();
          ctx.arc(ax + 18, ay + 18, 18, Math.PI, 0);
          ctx.fill();
        }
      }
    },
    3,
    1,
  );
  h.textures.push(travertineTex);

  // Outer lush Roman park grass base (matching the green parks around the Colosseum in Roma.png)
  const parkMat = new THREE.MeshStandardMaterial({
    color: 0x4c7c3e,
    roughness: 0.92,
    metalness: 0.02,
  });
  const parkGround = new THREE.Mesh(new THREE.PlaneGeometry(46, 38), parkMat);
  parkGround.rotation.x = -Math.PI / 2;
  parkGround.position.y = -0.15;
  parkGround.receiveShadow = true;
  root.add(parkGround);

  // Central Oval Roman Colosseum Arena Floor
  const arenaMat = new THREE.MeshStandardMaterial({
    map: arenaFloorTex,
    roughness: 0.88,
    metalness: 0.04,
  });
  const arenaFloor = new THREE.Mesh(new THREE.CylinderGeometry(10.8, 11.0, 0.22, 36), arenaMat);
  arenaFloor.scale.set(1.02, 1, 0.72);
  arenaFloor.position.set(0, -0.05, 0.2);
  arenaFloor.receiveShadow = true;
  root.add(arenaFloor);

  // Curved Colosseum Travertine Seating Tiers & Arched Walls framing North, West, and East
  const travertineMat = new THREE.MeshStandardMaterial({
    map: travertineTex,
    roughness: 0.82,
    metalness: 0.05,
  });
  const marbleMat = new THREE.MeshStandardMaterial({
    color: 0xe6d9c2,
    roughness: 0.62,
    metalness: 0.08,
  });
  const bannerMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.65,
    metalness: 0.1,
  });

  // Curved Colosseum arcade wall segments along the northern semicircle (angle -0.15pi to 1.15pi)
  const segCount = 14;
  for (let i = 0; i < segCount; i++) {
    const theta = -0.12 * Math.PI + (i / (segCount - 1)) * (1.24 * Math.PI);
    const rx = Math.cos(theta) * 10.6;
    const rz = -Math.sin(theta) * 7.6 + 0.3;

    // Lower seating tier
    const tier1 = new THREE.Mesh(new THREE.BoxGeometry(2.65, 1.35, 1.35), marbleMat);
    tier1.position.set(rx * 0.92, 0.65, rz * 0.92);
    tier1.lookAt(0, 0.65, 0.3);
    tier1.castShadow = true;
    tier1.receiveShadow = true;
    root.add(tier1);

    // Tall outer arched Colosseum facade
    const outerHeight = i >= 2 && i <= segCount - 3 ? 3.9 : 2.7;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(2.85, outerHeight, 1.25), travertineMat);
    wall.position.set(rx * 1.07, outerHeight / 2, rz * 1.07);
    wall.lookAt(0, outerHeight / 2, 0.3);
    wall.castShadow = true;
    wall.receiveShadow = true;
    root.add(wall);

    // Crimson imperial Roman banners every 3rd bay
    if (i % 3 === 1) {
      const banner = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.35, 0.08), bannerMat);
      banner.position.set(rx * 0.96, 1.65, rz * 0.96);
      banner.lookAt(0, 1.65, 0.3);
      root.add(banner);
    }
  }

  // Classical Roman Corinthian Marble Columns flanking the arena entrances
  const colGeo = new THREE.CylinderGeometry(0.24, 0.28, 3.1, 10);
  const capGeo = new THREE.BoxGeometry(0.75, 0.25, 0.75);
  for (const [cx, cz] of [
    [-8.2, 3.2],
    [8.2, 3.2],
    [-6.6, -5.2],
    [6.6, -5.2],
  ] as [number, number][]) {
    const col = new THREE.Mesh(colGeo, marbleMat);
    col.position.set(cx, 1.55, cz);
    col.castShadow = true;
    const cap = new THREE.Mesh(capGeo, marbleMat);
    cap.position.set(cx, 3.15, cz);
    const base = new THREE.Mesh(capGeo, marbleMat);
    base.position.set(cx, 0.12, cz);
    root.add(col, cap, base);
  }

  // Fountain of Rome (homage to Joseph vs Caesar's fountain duel!) on lower-left terrace
  const fountainGroup = new THREE.Group();
  fountainGroup.position.set(-8.6, 0, 5.2);
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 0.45, 14), marbleMat);
  basin.position.y = 0.22;
  basin.castShadow = true;
  const waterDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(1.02, 1.02, 0.06, 14),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.18, metalness: 0.35 }),
  );
  waterDisc.position.y = 0.42;
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 0.95, 10), marbleMat);
  spout.position.y = 0.65;
  fountainGroup.add(basin, waterDisc, spout);
  root.add(fountainGroup);

  // Mediterranean Italian Cypress Trees behind the Colosseum walls
  const cypressMat = new THREE.MeshStandardMaterial({ color: 0x2d5a27, roughness: 0.85 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4028, roughness: 0.9 });
  const cypressSpots: Array<[number, number, number]> = [
    [-11.8, -5.8, 1.1],
    [-12.6, -2.5, 0.95],
    [-11.4, 1.8, 1.05],
    [11.8, -5.5, 1.15],
    [12.5, -2.2, 0.95],
    [11.3, 2.0, 1.0],
    [-4.2, -9.8, 1.1],
    [4.4, -9.7, 1.05],
  ];
  cypressSpots.forEach(([tx, tz, sc], idx) => {
    const tree = new THREE.Group();
    tree.position.set(tx, -0.1, tz);
    tree.scale.setScalar(sc);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.9, 6), trunkMat);
    trunk.position.y = 0.45;
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.55, 3.4, 8), cypressMat);
    crown.position.y = 2.4;
    crown.castShadow = true;
    tree.add(trunk, crown);
    root.add(tree);
    h.swayers.push({ obj: tree, ampZ: 0.02, speed: 1.2 + idx * 0.1, phase: idx * 0.8 });
  });

  // 2 Roman Stone Braziers flanking the north imperial arch (1 subtle dynamic warm light)
  for (const [bx, bz, withLight] of [
    [-3.2, -6.1, true],
    [3.2, -6.1, false],
  ] as [number, number, boolean][]) {
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 1.05, 8), marbleMat);
    ped.position.set(bx, 0.52, bz);
    ped.castShadow = true;
    root.add(ped);

    const flame = createShaderFlame(bx, 1.12, bz, {
      scale: 0.72,
      outerColor: 0xea580c,
      midColor: 0xf59e0b,
      coreColor: 0xfef3c7,
      lightColor: 0xffb347,
      lightIntensity: 2.2,
      lightDistance: 12,
      withLight,
      phase: bx,
    });
    h.flames.push(flame);
    root.add(flame.group);
  }

  // Imperial Roman Gold & Crimson Duel Zone Frame + Floor Aura
  addDuelZoneFrame(root, 0xd97706, 0xfef3c7, h.pulsers);
  const aura = createFloorAura(3.9, 0xd97706, 0xf43f5e);
  aura.mesh.position.y = 0.075;
  root.add(aura.mesh);
  h.shaderUniforms.push(aura.uniforms);

  // Floating sunlit Mediterranean dust / arena motes
  const orbTex = makeSpriteTexture('ORB');
  h.textures.push(orbTex);
  const motes = createParticleSystem(
    isMobile ? 24 : 46,
    0xfef08a,
    0.26,
    { minX: -9.5, maxX: 9.5, minY: 0.3, maxY: 4.5, minZ: -6.5, maxZ: 5.5 },
    'FLOAT',
    orbTex,
    0.4,
  );
  h.particles.push(motes);
  root.add(motes.points);

  return h;
}

// =============================================================================
// ARENA 9: VENECIA (Sunlit Grand Canal, Rialto Bridge, Palazzi & Gondolas)
// =============================================================================
function buildVeneciaCanals(scene: THREE.Scene, isMobile: boolean): SceneHandles {
  const h = createEmptyHandles();
  const { root } = h;

  // Luminous sunlit Venetian Adriatic lagoon sky & soft aqua horizon
  scene.background = new THREE.Color(0x7ac7e6);
  scene.fog = new THREE.FogExp2(0x9bd7ec, 0.013);

  // Bright Italian sun + shimmering turquoise canal water bounce
  const hemi = new THREE.HemisphereLight(0xe4f7ff, 0x268899, 1.22);
  root.add(hemi);

  const sunLight = new THREE.DirectionalLight(0xfff4d8, 2.35);
  sunLight.position.set(12, 19, 9);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(isMobile ? 512 : 1024, isMobile ? 512 : 1024);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 46;
  sunLight.shadow.camera.left = -16;
  sunLight.shadow.camera.right = 16;
  sunLight.shadow.camera.top = 14;
  sunLight.shadow.camera.bottom = -14;
  sunLight.shadow.bias = -0.0005;
  root.add(sunLight);

  // Procedural Venetian Istrian marble & pale sandstone piazza paving
  const piazzaTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h2) => {
      ctx.fillStyle = '#ddd7cb';
      ctx.fillRect(0, 0, w, h2);
      const tile = 64;
      for (let y = 0; y < h2; y += tile) {
        for (let x = 0; x < w; x += tile) {
          const alt = ((x + y) / tile) % 2 === 0;
          ctx.fillStyle = alt ? '#e4dfd3' : '#cfc9bc';
          ctx.fillRect(x, y, tile, tile);
          ctx.strokeStyle = 'rgba(95, 92, 85, 0.28)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x, y, tile, tile);
        }
      }
      // Subtle Istrian stone border inlay
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 6;
      ctx.strokeRect(14, 14, w - 28, h2 - 28);
    },
    2,
    2,
  );
  h.textures.push(piazzaTex);

  // Gleaming turquoise-aqua Venetian Grand Canal water texture
  const canalTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h2) => {
      ctx.fillStyle = '#2596a8';
      ctx.fillRect(0, 0, w, h2);
      for (let y = 0; y < h2; y += 8) {
        ctx.fillStyle = y % 16 === 0 ? 'rgba(186, 245, 255, 0.32)' : 'rgba(15, 98, 118, 0.28)';
        ctx.fillRect(0, y, w, 3);
      }
    },
    6,
    5,
  );
  h.textures.push(canalTex);

  // Venetian Palazzo facade texture with sage-green arched shutters (matching Venecia.png!)
  const palazzoTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h2) => {
      ctx.fillStyle = '#e7d5be';
      ctx.fillRect(0, 0, w, h2);
      // Horizontal cornice moldings
      ctx.fillStyle = '#f3ece0';
      for (let y = 0; y < h2; y += 85) {
        ctx.fillRect(0, y, w, 7);
      }
      // Arched Venetian windows with sage-green shutters
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) {
          const wx = col * 84 + 18;
          const wy = row * 85 + 18;
          ctx.fillStyle = '#4e7762';
          ctx.fillRect(wx, wy + 12, 46, 46);
          ctx.beginPath();
          ctx.arc(wx + 23, wy + 14, 23, Math.PI, 0);
          ctx.fill();
          ctx.strokeStyle = '#f2ede4';
          ctx.lineWidth = 3;
          ctx.strokeRect(wx, wy + 12, 46, 46);
        }
      }
    },
    1,
    1,
  );
  h.textures.push(palazzoTex);

  // Wide Venetian Grand Canal water plane surrounding the entire stone quay
  const canalMat = new THREE.MeshStandardMaterial({
    map: canalTex,
    roughness: 0.2,
    metalness: 0.32,
  });
  const canalPlane = new THREE.Mesh(new THREE.PlaneGeometry(48, 40), canalMat);
  canalPlane.rotation.x = -Math.PI / 2;
  canalPlane.position.y = -0.35;
  root.add(canalPlane);

  // GLSL sunlit water shimmer mist across the Grand Canal
  const waterSheen = createMistLayer(42, 30, -0.22, 0x99f6e4, 0.16, 0.045, 0.015);
  h.shaderUniforms.push(waterSheen.uniforms);
  root.add(waterSheen.mesh);

  // Central Sunlit Venetian Marble Quay / Campo Duel Platform
  const istrianMat = new THREE.MeshStandardMaterial({
    color: 0xeae5db,
    roughness: 0.65,
    metalness: 0.06,
  });
  const piazzaMat = new THREE.MeshStandardMaterial({
    map: piazzaTex,
    roughness: 0.78,
    metalness: 0.06,
  });
  const quay = new THREE.Mesh(new THREE.BoxGeometry(14.4, 0.45, 9.2), piazzaMat);
  quay.position.set(0, -0.18, 0.6);
  quay.receiveShadow = true;
  root.add(quay);

  // White Istrian limestone coping trim around the canal quay edge
  const northEdge = new THREE.Mesh(new THREE.BoxGeometry(14.7, 0.14, 0.36), istrianMat);
  northEdge.position.set(0, 0.07, -3.95);
  const leftEdge = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 9.5), istrianMat);
  leftEdge.position.set(-7.15, 0.07, 0.6);
  const rightEdge = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 9.5), istrianMat);
  rightEdge.position.set(7.15, 0.07, 0.6);
  root.add(northEdge, leftEdge, rightEdge);

  // Iconic White Limestone Rialto Bridge spanning the northern Grand Canal
  const shutterGreenMat = new THREE.MeshStandardMaterial({ color: 0x4b7760, roughness: 0.72 });
  const rialtoGroup = new THREE.Group();
  rialtoGroup.position.set(0, 0, -8.3);

  // Central arched bridge deck + left/right ramps
  const bridgeCenter = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.4, 2.2), istrianMat);
  bridgeCenter.position.set(0, 1.85, 0);
  bridgeCenter.castShadow = true;
  const rampL = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.2, 2.1), istrianMat);
  rampL.position.set(-5.6, 1.05, 0);
  rampL.rotation.z = 0.24;
  rampL.castShadow = true;
  const rampR = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.2, 2.1), istrianMat);
  rampR.position.set(5.6, 1.05, 0);
  rampR.rotation.z = -0.24;
  rampR.castShadow = true;

  // Rialto portico arches & sage-green shop shutters along the top
  const porticoRoof = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.35, 2.3), istrianMat);
  porticoRoof.position.set(0, 3.65, 0);
  const shutterRow = new THREE.Mesh(new THREE.BoxGeometry(5.4, 1.05, 1.6), shutterGreenMat);
  shutterRow.position.set(0, 2.95, 0);
  rialtoGroup.add(bridgeCenter, rampL, rampR, porticoRoof, shutterRow);
  root.add(rialtoGroup);

  // Venetian Palazzi flanking the far left & right canal banks
  const roofTerracottaMat = new THREE.MeshStandardMaterial({ color: 0xb4533c, roughness: 0.85 });
  const palazzoSpecs = [
    { x: -11.4, z: -2.6, w: 3.6, d: 4.4, h: 4.6, color: 0xf2dfc8 },
    { x: -11.6, z: 2.8, w: 3.6, d: 4.4, h: 3.9, color: 0xe6b89c },
    { x: 11.4, z: -2.4, w: 3.6, d: 4.4, h: 4.4, color: 0xebd0a8 },
    { x: 11.6, z: 2.9, w: 3.6, d: 4.4, h: 4.8, color: 0xf0e4d2 },
  ];
  for (const p of palazzoSpecs) {
    const mat = new THREE.MeshStandardMaterial({
      map: palazzoTex,
      color: p.color,
      roughness: 0.72,
      metalness: 0.05,
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(p.w, p.h, p.d), mat);
    body.position.set(p.x, p.h / 2 - 0.3, p.z);
    body.castShadow = true;
    body.receiveShadow = true;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(p.w * 0.78, 1.15, 4), roofTerracottaMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(p.x, p.h + 0.25, p.z);
    root.add(body, roof);
  }

  // Traditional Venetian Gondolas bobbing gently in the turquoise Grand Canal
  const buildGondola = () => {
    const g = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.3, metalness: 0.25 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xf2c12e, roughness: 0.25, metalness: 0.8 });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.7 });

    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.28, 0.56), hullMat);
    hull.position.y = 0.08;
    hull.castShadow = true;
    const bow = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.72, 4), hullMat);
    bow.rotation.z = -Math.PI / 2;
    bow.position.set(1.62, 0.16, 0);
    const stern = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.65, 4), hullMat);
    stern.rotation.z = Math.PI / 2;
    stern.position.set(-1.58, 0.16, 0);
    const ferro = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.45, 0.06), brassMat);
    ferro.position.set(1.88, 0.36, 0);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.24, 0.42), seatMat);
    seat.position.set(0.05, 0.28, 0);

    g.add(hull, bow, stern, ferro, seat);
    return g;
  };

  const gondola1 = buildGondola();
  gondola1.position.set(-3.4, -0.24, -5.6);
  gondola1.rotation.y = 0.14;
  root.add(gondola1);
  h.bobbers.push({ obj: gondola1, baseY: -0.24, ampY: 0.05, speed: 1.7, phase: 0.2 });

  const gondola2 = buildGondola();
  gondola2.position.set(8.4, -0.24, -0.2);
  gondola2.rotation.y = Math.PI / 2 - 0.12;
  root.add(gondola2);
  h.bobbers.push({ obj: gondola2, baseY: -0.24, ampY: 0.045, speed: 1.45, phase: 1.9 });

  // Venetian Wooden Mooring Poles (Pali da Casada) along the canal edges
  const poleWoodMat = new THREE.MeshStandardMaterial({ color: 0x6b4b32, roughness: 0.85 });
  const poleStripeMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55 });
  for (const [px, pz] of [
    [-7.65, -3.5],
    [-7.65, 2.4],
    [7.65, -3.4],
    [7.65, 2.6],
    [2.4, -4.6],
    [-5.8, -4.6],
  ] as [number, number][]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.55, 8), poleWoodMat);
    pole.position.set(px, 0.32, pz);
    pole.castShadow = true;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.28, 8), poleStripeMat);
    band.position.set(px, 0.72, pz);
    root.add(pole, band);
  }

  // Turquoise & Gold Venetian Duel Zone Frame + Aqua Floor Aura
  addDuelZoneFrame(root, 0x06b6d4, 0xfef08a, h.pulsers);
  const aura = createFloorAura(3.9, 0x06b6d4, 0x38bdf8);
  aura.mesh.position.y = 0.06;
  root.add(aura.mesh);
  h.shaderUniforms.push(aura.uniforms);

  // Sparkling lagoon sunlit water mist motes
  const orbTex = makeSpriteTexture('ORB');
  h.textures.push(orbTex);
  const waterMotes = createParticleSystem(
    isMobile ? 26 : 50,
    0xbae6fd,
    0.26,
    { minX: -10.0, maxX: 10.0, minY: 0.2, maxY: 4.2, minZ: -7.5, maxZ: 5.5 },
    'FLOAT',
    orbTex,
    0.45,
  );
  h.particles.push(waterMotes);
  root.add(waterMotes.points);

  return h;
}

// =============================================================================
// ARENA 10: ISLA AIR SUPPLENA (Hamon Citadel, Hell Climb Pillar & Adriatic Cliffs)
// =============================================================================
function buildAirSupplena(scene: THREE.Scene, isMobile: boolean): SceneHandles {
  const h = createEmptyHandles();
  const { root } = h;

  // Crisp windswept Adriatic coastal daylight sky
  scene.background = new THREE.Color(0x5b8ab5);
  scene.fog = new THREE.FogExp2(0x80a6c7, 0.014);

  // Bright solar Hamon sunlight + cool coastal sky bounce
  const hemi = new THREE.HemisphereLight(0xd9ecff, 0x3b4d63, 1.18);
  root.add(hemi);

  const sunLight = new THREE.DirectionalLight(0xfff1c2, 2.4);
  sunLight.position.set(-10, 20, 8);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(isMobile ? 512 : 1024, isMobile ? 512 : 1024);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 46;
  sunLight.shadow.camera.left = -16;
  sunLight.shadow.camera.right = 16;
  sunLight.shadow.camera.top = 14;
  sunLight.shadow.camera.bottom = -14;
  sunLight.shadow.bias = -0.0005;
  root.add(sunLight);

  // Procedural Air Supplena Citadel Slate Courtyard with Golden Hamon Sunburst Inlay
  const courtyardTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h2) => {
      ctx.fillStyle = '#6c7480';
      ctx.fillRect(0, 0, w, h2);
      // Stone slab grid
      ctx.strokeStyle = 'rgba(32, 38, 46, 0.45)';
      ctx.lineWidth = 3;
      for (let x = 0; x <= w; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h2);
        ctx.stroke();
      }
      for (let y = 0; y <= h2; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      // Subtle inlaid golden Hamon sunburst rings in the center
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.42)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(w / 2, h2 / 2, 165, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w / 2, h2 / 2, 95, 0, Math.PI * 2);
      ctx.stroke();
    },
    1,
    1,
  );
  h.textures.push(courtyardTex);

  // Deep Adriatic sapphire coastal sea surrounding the island cliffs
  const seaTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h2) => {
      ctx.fillStyle = '#1b4f7a';
      ctx.fillRect(0, 0, w, h2);
      for (let y = 0; y < h2; y += 10) {
        ctx.fillStyle = y % 20 === 0 ? 'rgba(186, 230, 253, 0.25)' : 'rgba(12, 42, 72, 0.35)';
        ctx.fillRect(0, y, w, 4);
      }
    },
    6,
    5,
  );
  h.textures.push(seaTex);

  const seaPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(48, 40),
    new THREE.MeshStandardMaterial({ map: seaTex, roughness: 0.28, metalness: 0.32 }),
  );
  seaPlane.rotation.x = -Math.PI / 2;
  seaPlane.position.y = -1.4;
  root.add(seaPlane);

  // Rocky Coastal Cliff Base supporting the Air Supplena training courtyard
  const cliffMat = new THREE.MeshStandardMaterial({ color: 0x4f5560, roughness: 0.92, metalness: 0.05 });
  const citadelStoneMat = new THREE.MeshStandardMaterial({
    color: 0x9aa3b0,
    roughness: 0.72,
    metalness: 0.12,
  });
  const darkSlateMat = new THREE.MeshStandardMaterial({
    color: 0x303742,
    roughness: 0.55,
    metalness: 0.28,
  });
  const oiledPillarMat = new THREE.MeshStandardMaterial({
    color: 0x262d38,
    roughness: 0.18,
    metalness: 0.65,
  });
  const hamonGoldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xd97706,
    emissiveIntensity: 0.45,
    roughness: 0.25,
    metalness: 0.85,
  });

  const cliffBase = new THREE.Mesh(new THREE.CylinderGeometry(11.6, 13.8, 1.4, 16), cliffMat);
  cliffBase.scale.set(1.06, 1, 0.76);
  cliffBase.position.set(0, -0.75, 0.4);
  cliffBase.receiveShadow = true;
  root.add(cliffBase);

  // Central Training Courtyard Floor
  const courtyard = new THREE.Mesh(
    new THREE.BoxGeometry(14.8, 0.28, 9.6),
    new THREE.MeshStandardMaterial({ map: courtyardTex, roughness: 0.78, metalness: 0.08 }),
  );
  courtyard.position.set(0, -0.05, 0.5);
  courtyard.receiveShadow = true;
  root.add(courtyard);

  // Stone crenellated parapet wall segments along left & right flanks
  for (const side of [-1, 1]) {
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.75, 9.8), citadelStoneMat);
    parapet.position.set(side * 7.55, 0.35, 0.5);
    parapet.castShadow = true;
    parapet.receiveShadow = true;
    root.add(parapet);
  }

  // ICONIC CENTERPIECE: The Hell Climb Pillar (Pilar Aceitado) at the North edge!
  const pillarGroup = new THREE.Group();
  pillarGroup.position.set(0, 0, -7.2);
  const pillarBase = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.1, 0.9, 14), citadelStoneMat);
  pillarBase.position.y = 0.45;
  pillarBase.castShadow = true;
  const pillarShaft = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.28, 6.8, 16), oiledPillarMat);
  pillarShaft.position.y = 3.9;
  pillarShaft.castShadow = true;
  // Glistening golden Hamon spiral rings climbing the oiled pillar
  for (const ry of [1.6, 3.1, 4.6, 6.0]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.18 - ry * 0.025, 0.075, 8, 20), hamonGoldMat);
    ring.rotation.x = Math.PI / 2 + 0.12;
    ring.position.y = ry;
    pillarGroup.add(ring);
  }
  const pillarCap = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.05, 0.42, 16), citadelStoneMat);
  pillarCap.position.y = 7.4;
  pillarGroup.add(pillarBase, pillarShaft, pillarCap);
  root.add(pillarGroup);

  // Flanking Gothic Citadel Spires (matching the dramatic silhouette in Isla Air Supplena.png!)
  const spireConfigs: Array<[number, number, number, number]> = [
    [-5.8, -6.8, 1.35, 4.2],
    [5.8, -6.8, 1.35, 4.2],
    [-9.6, -4.6, 1.2, 3.8],
    [9.6, -4.6, 1.2, 3.8],
    [-9.8, 1.6, 1.05, 3.2],
    [9.8, 1.6, 1.05, 3.2],
  ];
  for (const [sx, sz, sw, sh] of spireConfigs) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(sw, sh, sw), citadelStoneMat);
    tower.position.set(sx, sh / 2 - 0.1, sz);
    tower.castShadow = true;
    tower.receiveShadow = true;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(sw * 0.72, 2.4, 4), darkSlateMat);
    spire.rotation.y = Math.PI / 4;
    spire.position.set(sx, sh + 1.05, sz);
    spire.castShadow = true;
    root.add(tower, spire);
  }

  // 2 Golden Hamon Training Braziers flanking the Hell Climb Pillar (1 dynamic light)
  for (const [bx, bz, withLight] of [
    [-3.1, -5.6, true],
    [3.1, -5.6, false],
  ] as [number, number, boolean][]) {
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 0.95, 8), citadelStoneMat);
    ped.position.set(bx, 0.48, bz);
    ped.castShadow = true;
    root.add(ped);

    const flame = createShaderFlame(bx, 1.05, bz, {
      scale: 0.78,
      outerColor: 0xd97706,
      midColor: 0xfacc15,
      coreColor: 0xfefce8,
      lightColor: 0xfde047,
      lightIntensity: 2.6,
      lightDistance: 13,
      withLight,
      phase: bx,
    });
    h.flames.push(flame);
    root.add(flame.group);
  }

  // Electric-Gold Hamon Duel Zone Frame & Solar Floor Aura
  addDuelZoneFrame(root, 0xfacc15, 0xfef9c3, h.pulsers);
  const aura = createFloorAura(4.0, 0xfacc15, 0x38bdf8);
  aura.mesh.position.y = 0.1;
  root.add(aura.mesh);
  h.shaderUniforms.push(aura.uniforms);

  // Coastal Adriatic Sea Spray Mist around the cliffs
  const seaMist = createMistLayer(42, 30, -0.65, 0xbae6fd, 0.18, -0.04, 0.015);
  h.shaderUniforms.push(seaMist.uniforms);
  root.add(seaMist.mesh);

  // Rising Golden Hamon Energy Sparks across the training courtyard
  const orbTex = makeSpriteTexture('ORB');
  h.textures.push(orbTex);
  const hamonSparks = createParticleSystem(
    isMobile ? 30 : 58,
    0xfde047,
    0.28,
    { minX: -9.5, maxX: 9.5, minY: 0.2, maxY: 5.5, minZ: -7.5, maxZ: 5.5 },
    'RISE',
    orbTex,
    0.72,
  );
  h.particles.push(hamonSparks);
  root.add(hamonSparks.points);

  return h;
}

// =============================================================================
// ARENA 11: HOTEL GESSLER (Snowy Swiss Alps Abandoned Hotel & Caesar's Last Hamon · 1938)
// =============================================================================
function buildHotelGessler(scene: THREE.Scene, isMobile: boolean): SceneHandles {
  const h = createEmptyHandles();
  const { root } = h;

  // Crisp Swiss Alpine winter sky & misty mountain horizon
  scene.background = new THREE.Color(0x9bc7e6);
  scene.fog = new THREE.FogExp2(0xc4dff2, 0.014);

  // Cool winter sky bounce + dramatic diagonal golden sunbeam piercing the clouds
  const hemi = new THREE.HemisphereLight(0xeef7ff, 0x4b5c6e, 1.25);
  root.add(hemi);

  const sunLight = new THREE.DirectionalLight(0xfff1cc, 2.25);
  sunLight.position.set(11, 18, 8);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(isMobile ? 512 : 1024, isMobile ? 512 : 1024);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 48;
  sunLight.shadow.camera.left = -16;
  sunLight.shadow.camera.right = 16;
  sunLight.shadow.camera.top = 14;
  sunLight.shadow.camera.bottom = -14;
  sunLight.shadow.bias = -0.0005;
  root.add(sunLight);

  // Procedural snow-dusted Swiss stone hall / courtyard flagstones
  const hallTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h2) => {
      ctx.fillStyle = '#9aa4b0';
      ctx.fillRect(0, 0, w, h2);
      const tile = 64;
      for (let y = 0; y < h2; y += tile) {
        for (let x = 0; x < w; x += tile) {
          const alt = ((x + y) / tile) % 2 === 0;
          ctx.fillStyle = alt ? '#a7b2be' : '#8d97a4';
          ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
          ctx.strokeStyle = 'rgba(35, 42, 52, 0.38)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 2, y + 2, tile - 4, tile - 4);
        }
      }
      // Subtle drifted snow patches along edges
      ctx.fillStyle = 'rgba(240, 248, 255, 0.45)';
      ctx.fillRect(0, 0, w, 26);
      ctx.fillRect(0, h2 - 26, w, 26);
      ctx.fillRect(0, 0, 26, h2);
      ctx.fillRect(w - 26, 0, 26, h2);
    },
    2,
    2,
  );
  h.textures.push(hallTex);

  // Sculpted snow-covered Alpine slope around the perimeter
  const snowMat = new THREE.MeshStandardMaterial({
    color: 0xeaf4fc,
    roughness: 0.78,
    metalness: 0.05,
  });
  const snowFloor = new THREE.Mesh(new THREE.PlaneGeometry(42, 30), snowMat);
  snowFloor.rotation.x = -Math.PI / 2;
  snowFloor.receiveShadow = true;
  root.add(snowFloor);

  // Central abandoned Hotel Gessler stone floor slab
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(13.2, 0.14, 8.0),
    new THREE.MeshStandardMaterial({ map: hallTex, roughness: 0.82, metalness: 0.08 }),
  );
  slab.position.y = 0.03;
  slab.receiveShadow = true;
  root.add(slab);

  // Materials for Hotel Gessler facade, spires, ruins & alpine pines
  const hotelStoneMat = new THREE.MeshStandardMaterial({ color: 0x6c737d, roughness: 0.86 });
  const hotelTrimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.65 });
  const roofSlateMat = new THREE.MeshStandardMaterial({ color: 0x2c3440, roughness: 0.6, metalness: 0.25 });
  const darkWindowMat = new THREE.MeshStandardMaterial({ color: 0x151a22, roughness: 0.25, metalness: 0.5 });
  const pineGreenMat = new THREE.MeshStandardMaterial({ color: 0x1f4a38, roughness: 0.88 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x473022, roughness: 0.9 });
  const peakRockMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 });

  // Grand Twin-Towered Abandoned Swiss Hotel Facade (matching Hotel Gessler.png!)
  const hotel = new THREE.Group();
  hotel.position.set(0, 0, -6.4);

  // Central hotel wing
  const centerBody = new THREE.Mesh(new THREE.BoxGeometry(6.2, 3.2, 2.2), hotelStoneMat);
  centerBody.position.set(0, 1.6, 0);
  centerBody.castShadow = true;
  const centerCornice = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.22, 2.4), hotelTrimMat);
  centerCornice.position.set(0, 3.25, 0);
  const centerArch = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.7, 0.3), darkWindowMat);
  centerArch.position.set(0, 0.9, 1.05);
  const centerBalcony = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.24, 0.6), hotelTrimMat);
  centerBalcony.position.set(0, 1.9, 1.2);
  hotel.add(centerBody, centerCornice, centerArch, centerBalcony);

  // Twin side towers with mansard roofs & lightning-rod spires
  for (const side of [-1, 1]) {
    const tx = side * 3.8;
    const tower = new THREE.Mesh(new THREE.BoxGeometry(2.3, 4.1, 2.5), hotelStoneMat);
    tower.position.set(tx, 2.05, 0.25);
    tower.castShadow = true;
    const towerTrim = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.22, 2.75), hotelTrimMat);
    towerTrim.position.set(tx, 4.15, 0.25);
    const mansard = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.45, 1.15, 4), roofSlateMat);
    mansard.rotation.y = Math.PI / 4;
    mansard.position.set(tx, 4.82, 0.25);
    const snowCap = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 1.05, 0.25, 4), snowMat);
    snowCap.rotation.y = Math.PI / 4;
    snowCap.position.set(tx, 5.28, 0.25);
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 1.1, 6), roofSlateMat);
    spire.position.set(tx, 5.9, 0.25);
    // Dark tall hotel windows
    for (const wy of [1.2, 2.8]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.95, 0.14), darkWindowMat);
      win.position.set(tx, wy, 1.48);
      hotel.add(win);
    }
    hotel.add(tower, towerTrim, mansard, snowCap, spire);
  }
  root.add(hotel);

  // Jagged Snow-Capped Swiss Alpine Mountain Peaks in far background
  const peaks: [number, number, number, number][] = [
    [-11.2, -7.8, 3.8, 6.2],
    [-7.6, -8.8, 3.2, 5.1],
    [7.8, -8.6, 3.4, 5.4],
    [11.4, -7.6, 4.0, 6.5],
  ];
  for (const [px, pz, rad, ht] of peaks) {
    const mtn = new THREE.Mesh(new THREE.ConeGeometry(rad, ht, 5), peakRockMat);
    mtn.position.set(px, ht / 2 - 0.1, pz);
    mtn.rotation.y = px * 0.3;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.56, ht * 0.52, 5), snowMat);
    cap.position.set(px, ht * 0.74, pz);
    cap.rotation.y = px * 0.3;
    root.add(mtn, cap);
  }

  // Snow-Laden Alpine Pine Trees framing both flanks (gently swaying in the wind)
  const pineCoords: [number, number, number][] = [
    [-8.6, -4.4, 1.15],
    [-9.4, -1.5, 1.0],
    [-8.4, 1.8, 1.1],
    [-9.0, 4.5, 0.95],
    [8.6, -4.4, 1.1],
    [9.4, -1.4, 1.05],
    [8.4, 1.9, 1.15],
    [9.0, 4.4, 0.95],
  ];
  pineCoords.forEach(([tx, tz, sc], i) => {
    const tree = new THREE.Group();
    tree.position.set(tx, 0, tz);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * sc, 0.2 * sc, 1.0 * sc, 6), trunkMat);
    trunk.position.y = 0.5 * sc;
    const boughs = new THREE.Group();
    boughs.position.y = 0.9 * sc;
    for (let tier = 0; tier < 3; tier++) {
      const r = (1.05 - tier * 0.24) * sc;
      const th = (1.15 - tier * 0.15) * sc;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, th, 7), pineGreenMat);
      cone.position.y = tier * 0.65 * sc + 0.4 * sc;
      cone.castShadow = true;
      const frost = new THREE.Mesh(new THREE.ConeGeometry(r * 0.72, th * 0.48, 7), snowMat);
      frost.position.y = tier * 0.65 * sc + 0.66 * sc;
      boughs.add(cone, frost);
    }
    tree.add(trunk, boughs);
    root.add(tree);
    h.swayers.push({ obj: boughs, ampZ: 0.04, speed: 1.5 + (i % 3) * 0.2, phase: i * 1.1 });
  });

  // Iconic Broken Stone Cross & Glowing Golden Sunbeam Shaft (Caesar's Last Stand!)
  const crossGroup = new THREE.Group();
  crossGroup.position.set(7.1, 0.16, -2.5);
  crossGroup.rotation.y = -0.35;
  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 1.7), hotelTrimMat);
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.22, 0.5), hotelTrimMat);
  crossH.position.z = -0.25;
  crossGroup.add(crossV, crossH);
  root.add(crossGroup);

  // Translucent Golden Sunbeam Shaft piercing down onto the ruins
  const sunbeam = new THREE.Mesh(
    new THREE.ConeGeometry(1.45, 7.2, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffe899,
      transparent: true,
      opacity: 0.13,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  sunbeam.position.set(6.5, 3.2, -2.3);
  sunbeam.rotation.z = -0.22;
  root.add(sunbeam);

  // Floating Golden-Crimson Hamon Bubble Orbs (Caesar's final bubble!)
  const bubbleMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.75,
    transparent: true,
    opacity: 0.78,
    roughness: 0.1,
    metalness: 0.3,
  });
  h.pulsers.push({ mat: bubbleMat, base: 0.65, amp: 0.35, speed: 2.2, phase: 0 });
  const bubbleSpots: [number, number, number, number][] = [
    [-6.6, 1.5, -2.4, 0.28],
    [6.9, 1.6, -2.4, 0.34],
    [-6.8, 1.4, 2.5, 0.24],
    [6.7, 1.35, 2.6, 0.26],
  ];
  bubbleSpots.forEach(([bx, by, bz, br], i) => {
    const bubble = new THREE.Mesh(new THREE.SphereGeometry(br, 14, 14), bubbleMat);
    bubble.position.set(bx, by, bz);
    root.add(bubble);
    h.bobbers.push({ obj: bubble, baseY: by, ampY: 0.25, speed: 1.7 + i * 0.2, phase: i * 1.4 });
  });

  // 2 Warm Golden Entrance Lantern PointLights (<= 2 dynamic lights rule)
  const lanternL = new THREE.PointLight(0xffd27d, 4.2, 14, 1.6);
  lanternL.position.set(-5.8, 2.5, -3.5);
  const lanternR = new THREE.PointLight(0xffd27d, 4.2, 14, 1.6);
  lanternR.position.set(6.5, 2.5, -2.3);
  root.add(lanternL, lanternR);

  // Duel Zone Frame + GLSL Golden Hamon / Ice Aura
  addDuelZoneFrame(root, 0x38bdf8, 0xfacc15, h.pulsers);
  const aura = createFloorAura(3.4, 0x38bdf8, 0xfacc15);
  aura.mesh.position.y = 0.11;
  root.add(aura.mesh);
  h.shaderUniforms.push(aura.uniforms);

  // Falling Swiss Alpine Snowflakes + Rising Golden Hamon Sparks
  const orbTex = makeSpriteTexture('ORB');
  h.textures.push(orbTex);
  const snow = createParticleSystem(
    isMobile ? 85 : 170,
    0xffffff,
    0.26,
    { minX: -12.5, maxX: 12.5, minY: 0.2, maxY: 9.5, minZ: -8.5, maxZ: 8.5 },
    'PETAL',
    orbTex,
    0.85,
  );
  const hamonGlow = createParticleSystem(
    isMobile ? 35 : 65,
    0xfde047,
    0.24,
    { minX: -9.5, maxX: 9.5, minY: 0.2, maxY: 6.0, minZ: -6.5, maxZ: 6.5 },
    'RISE',
    orbTex,
    0.72,
  );
  h.particles.push(snow, hamonGlow);
  root.add(snow.points, hamonGlow.points);

  return h;
}

// =============================================================================
// ARENA 12: PIEDRA DEL TACÓN ESQUELETO (Skeleton Heel Stone Chariot Colosseum · 1939)
// =============================================================================
function buildSkeletonHeelStone(scene: THREE.Scene, isMobile: boolean): SceneHandles {
  const h = createEmptyHandles();
  const { root } = h;

  // Dramatic moonlit Swiss mountain night sky & cold rocky mist
  scene.background = new THREE.Color(0x0b111c);
  scene.fog = new THREE.FogExp2(0x111a29, 0.022);

  // Crisp silver moonlight + deep slate bounce
  const hemi = new THREE.HemisphereLight(0xa5c8f0, 0x1e293b, 0.95);
  root.add(hemi);

  const moonLight = new THREE.DirectionalLight(0xd8ecff, 1.85);
  moonLight.position.set(-10, 19, -7);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(isMobile ? 512 : 1024, isMobile ? 512 : 1024);
  moonLight.shadow.camera.near = 2;
  moonLight.shadow.camera.far = 48;
  moonLight.shadow.camera.left = -16;
  moonLight.shadow.camera.right = 16;
  moonLight.shadow.camera.top = 14;
  moonLight.shadow.camera.bottom = -14;
  moonLight.shadow.bias = -0.0005;
  root.add(moonLight);

  // Procedural Concentric Chariot Track & Ancient Cracked Megalithic Stone Texture
  const colosseumTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h2) => {
      ctx.fillStyle = '#2d333d';
      ctx.fillRect(0, 0, w, h2);
      const cx = w / 2;
      const cy = h2 / 2;
      // Concentric weathered stone rings (matching Skeleton Heel Stone crater!)
      for (let r = 240; r >= 48; r -= 26) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = (r / 26) % 2 === 0 ? '#3a424f' : '#2f3642';
        ctx.fill();
        ctx.strokeStyle = 'rgba(12, 16, 24, 0.65)';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      // Radial stone slab joints
      ctx.strokeStyle = 'rgba(14, 18, 26, 0.5)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 52, cy + Math.sin(a) * 52);
        ctx.lineTo(cx + Math.cos(a) * 245, cy + Math.sin(a) * 245);
        ctx.stroke();
      }
      // Chariot wheel rut marks in pale dust
      ctx.strokeStyle = 'rgba(186, 210, 232, 0.16)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(cx, cy, 155, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 178, 0, Math.PI * 2);
      ctx.stroke();
      // Central abyssal pit
      const pitGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 48);
      pitGrad.addColorStop(0, '#04060a');
      pitGrad.addColorStop(0.75, '#0b0f18');
      pitGrad.addColorStop(1, '#262d38');
      ctx.fillStyle = pitGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, 48, 0, Math.PI * 2);
      ctx.fill();
    },
    1,
    1,
  );
  h.textures.push(colosseumTex);

  // Outer rocky alpine crater bed
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x262d38, roughness: 0.92, metalness: 0.06 });
  const outerGround = new THREE.Mesh(new THREE.PlaneGeometry(42, 30), rockMat);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.receiveShadow = true;
  root.add(outerGround);

  // Main Circular Stepped Stone Chariot Track
  const arenaFloor = new THREE.Mesh(
    new THREE.CylinderGeometry(8.8, 9.2, 0.16, 48),
    new THREE.MeshStandardMaterial({ map: colosseumTex, roughness: 0.84, metalness: 0.1 }),
  );
  arenaFloor.position.y = 0.04;
  arenaFloor.receiveShadow = true;
  root.add(arenaFloor);

  // Raised Stepped Amphitheater Stone Rim curving around the outer flanks
  const monolithMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.88, metalness: 0.08 });
  const darkSlateMat = new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.9 });
  const rimTiers: [number, number, number][] = [
    [9.1, 0.45, 0.25],
    [10.2, 0.95, 0.55],
    [11.4, 1.55, 0.85],
  ];
  for (const [rad, ht, yPos] of rimTiers) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.65, 6, 36), monolithMat);
    rim.rotation.x = Math.PI / 2;
    rim.scale.set(1.12, 0.84, ht);
    rim.position.y = yPos;
    rim.receiveShadow = true;
    root.add(rim);
  }

  // Megalithic Standing Monoliths / Stonehenge Pillars around the crater rim (matching the manga!)
  const pillarSpots: [number, number, number, number][] = [
    [-8.6, -4.4, 4.4, 0.15],
    [-9.2, -0.8, 3.6, -0.1],
    [-8.4, 3.6, 4.0, 0.08],
    [8.6, -4.4, 4.6, -0.12],
    [9.2, -0.8, 3.8, 0.12],
    [8.4, 3.6, 4.2, -0.06],
    [-4.2, -6.4, 4.8, 0.04],
    [4.2, -6.4, 4.5, -0.05],
  ];
  for (const [px, pz, ph, tilt] of pillarSpots) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.54, ph, 6), monolithMat);
    pillar.position.set(px, ph / 2, pz);
    pillar.rotation.z = tilt;
    pillar.castShadow = true;
    root.add(pillar);
  }

  // Iconic Dolmen / Broken Stone Archway (upper background)
  const dolmen = new THREE.Group();
  dolmen.position.set(0, 0, -6.8);
  const dLeft = new THREE.Mesh(new THREE.BoxGeometry(0.95, 3.4, 0.95), monolithMat);
  dLeft.position.set(-1.9, 1.7, 0);
  dLeft.castShadow = true;
  const dRight = new THREE.Mesh(new THREE.BoxGeometry(0.95, 3.2, 0.95), monolithMat);
  dRight.position.set(1.9, 1.6, 0);
  dRight.castShadow = true;
  const dLintel = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.72, 1.25), darkSlateMat);
  dLintel.position.set(0, 3.55, 0);
  dLintel.rotation.z = -0.04;
  dLintel.castShadow = true;
  dolmen.add(dLeft, dRight, dLintel);
  root.add(dolmen);

  // 4 Ancient Stone Torch Pedestals with GLSL Volumetric Roaring Flames (2 dynamic lights!)
  const torchCoords: [number, number][] = [
    [-7.1, -3.2],
    [-7.1, 3.2],
    [7.1, -3.2],
    [7.1, 3.2],
  ];
  torchCoords.forEach(([tx, tz], i) => {
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.48, 1.6, 7), darkSlateMat);
    ped.position.set(tx, 0.8, tz);
    ped.castShadow = true;
    root.add(ped);

    const flame = createShaderFlame(tx, 1.56, tz, {
      scale: 1.22,
      outerColor: 0xe83b00,
      midColor: 0xff9d1a,
      coreColor: 0xfff4c2,
      lightColor: 0xff8c2b,
      lightIntensity: 5.8,
      lightDistance: 16,
      withLight: i === 0 || i === 3,
      phase: i * 1.55,
    });
    h.flames.push(flame);
    root.add(flame.group);
  });

  // Duel Zone Frame + GLSL Swirling Wind/Chariot Aura (Wamuu's Wind Mode!)
  addDuelZoneFrame(root, 0x38bdf8, 0xf59e0b, h.pulsers);
  const aura = createFloorAura(3.6, 0x38bdf8, 0x94a3b8);
  aura.mesh.position.y = 0.135;
  root.add(aura.mesh);
  h.shaderUniforms.push(aura.uniforms);

  // GLSL Swirling Alpine Wind Mist + Flying Dust & Sparks
  const windVeil = createMistLayer(28, 18, 0.45, 0x93c5fd, 0.14, 1.5, -0.35);
  h.shaderUniforms.push(windVeil.uniforms);
  root.add(windVeil.mesh);

  const orbTex = makeSpriteTexture('ORB');
  h.textures.push(orbTex);
  const windDust = createParticleSystem(
    isMobile ? 95 : 185,
    0xcbe7ff,
    0.26,
    { minX: -12.5, maxX: 12.5, minY: 0.2, maxY: 6.2, minZ: -8.5, maxZ: 8.5 },
    'SAND',
    orbTex,
    0.62,
  );
  const embers = createParticleSystem(
    isMobile ? 35 : 65,
    0xffa94d,
    0.24,
    { minX: -9.5, maxX: 9.5, minY: 0.2, maxY: 6.5, minZ: -6.5, maxZ: 6.5 },
    'RISE',
    orbTex,
    0.78,
  );
  h.particles.push(windDust, embers);
  root.add(windDust.points, embers.points);

  return h;
}

// =============================================================================
// ARENA 13: ISLA VOLCÁN (Erupting Caldera, GLSL Molten Lava & Tyrrhenian Sea · 1939)
// =============================================================================
function buildIslaVolcan(scene: THREE.Scene, isMobile: boolean): SceneHandles {
  const h = createEmptyHandles();
  const { root } = h;

  // Dramatic volcanic haze over deep Mediterranean twilight-blue sky
  scene.background = new THREE.Color(0x160a08);
  scene.fog = new THREE.FogExp2(0x240e09, 0.022);

  // Fiery magma underglow + smoky sky bounce
  const hemi = new THREE.HemisphereLight(0xffb07c, 0x5c1808, 1.15);
  root.add(hemi);

  const sunLight = new THREE.DirectionalLight(0xffcb8c, 1.65);
  sunLight.position.set(10, 18, 7);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(isMobile ? 512 : 1024, isMobile ? 512 : 1024);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 48;
  sunLight.shadow.camera.left = -16;
  sunLight.shadow.camera.right = 16;
  sunLight.shadow.camera.top = 14;
  sunLight.shadow.camera.bottom = -14;
  sunLight.shadow.bias = -0.0005;
  root.add(sunLight);

  // Procedural Cracked Volcanic Basalt Plateau Texture + Bump Map
  const basaltTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h2) => {
      ctx.fillStyle = '#221d1d';
      ctx.fillRect(0, 0, w, h2);
      // Polygonal volcanic rock slabs
      for (let i = 0; i < 42; i++) {
        const rx = ((i * 97) % 480) + 16;
        const ry = ((i * 131) % 480) + 16;
        const rad = 32 + (i % 4) * 14;
        ctx.fillStyle = i % 2 === 0 ? '#2b2424' : '#1c1717';
        ctx.beginPath();
        ctx.arc(rx, ry, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      // Glowing hairline magma fissures across the basalt
      ctx.strokeStyle = 'rgba(255, 92, 20, 0.42)';
      ctx.lineWidth = 2.5;
      for (let f = 0; f < 9; f++) {
        ctx.beginPath();
        const sy = (f * 61) % h2;
        ctx.moveTo(0, sy);
        ctx.bezierCurveTo(w * 0.3, sy + 28, w * 0.65, sy - 24, w, (sy + 40) % h2);
        ctx.stroke();
      }
    },
    3,
    2,
  );
  const basaltBump = makeCanvasTexture(
    256,
    256,
    (ctx, w, h2) => {
      ctx.fillStyle = '#888888';
      ctx.fillRect(0, 0, w, h2);
      ctx.strokeStyle = '#181818';
      ctx.lineWidth = 4;
      for (let f = 0; f < 9; f++) {
        const sy = (f * 31) % h2;
        ctx.beginPath();
        ctx.moveTo(0, sy);
        ctx.lineTo(w, (sy + 20) % h2);
        ctx.stroke();
      }
    },
    3,
    2,
    false,
  );
  h.textures.push(basaltTex, basaltBump);

  // Far Tyrrhenian Sea Rim (matching Isla Volcán's island-in-the-sea coastline!)
  const seaMat = new THREE.MeshStandardMaterial({
    color: 0x0e3b5c,
    roughness: 0.28,
    metalness: 0.45,
  });
  const seaFloor = new THREE.Mesh(new THREE.PlaneGeometry(46, 34), seaMat);
  seaFloor.rotation.x = -Math.PI / 2;
  seaFloor.position.y = -0.18;
  root.add(seaFloor);

  // GLSL Flowing Molten Lava Caldera Lake surrounding the basalt duel plateau
  const lavaUniforms = { uTime: { value: 0 } };
  h.shaderUniforms.push(lavaUniforms);
  const lavaMat = new THREE.ShaderMaterial({
    vertexShader: LAVA_VERT,
    fragmentShader: LAVA_FRAG,
    uniforms: lavaUniforms,
  });
  const lavaLake = new THREE.Mesh(new THREE.CircleGeometry(14.5, 40), lavaMat);
  lavaLake.rotation.x = -Math.PI / 2;
  lavaLake.position.y = -0.02;
  root.add(lavaLake);

  // Central Cracked Basalt Island Duel Plateau
  const plateauMat = new THREE.MeshStandardMaterial({
    map: basaltTex,
    bumpMap: basaltBump,
    bumpScale: 0.08,
    roughness: 0.85,
    metalness: 0.12,
  });
  const plateau = new THREE.Mesh(new THREE.BoxGeometry(13.0, 0.24, 7.8), plateauMat);
  plateau.position.y = 0.04;
  plateau.receiveShadow = true;
  root.add(plateau);

  // Sculpted Volcanic Basalt Crags & Hexagonal Rock Spires around the caldera
  const cragMat = new THREE.MeshStandardMaterial({ color: 0x262020, roughness: 0.92, metalness: 0.08 });
  const scorchedMat = new THREE.MeshStandardMaterial({ color: 0x3b2722, roughness: 0.88 });
  const scrubMat = new THREE.MeshStandardMaterial({ color: 0x2d4a2b, roughness: 0.9 });

  // Erupting Main Volcanic Cone at upper-center (z = -7.0)
  const volcano = new THREE.Group();
  volcano.position.set(0, 0, -7.0);
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 4.6, 4.2, 12), cragMat);
  cone.position.y = 2.0;
  cone.castShadow = true;
  const craterGlow = new THREE.Mesh(
    new THREE.CircleGeometry(1.42, 16),
    new THREE.MeshBasicMaterial({ color: 0xff6a00 }),
  );
  craterGlow.rotation.x = -Math.PI / 2;
  craterGlow.position.y = 4.12;
  volcano.add(cone, craterGlow);
  root.add(volcano);

  // Giant GLSL Volumetric Eruption Plume atop the Volcano Crater
  const eruptionFlame = createShaderFlame(0, 3.95, -7.0, {
    scale: 2.35,
    outerColor: 0xd91e00,
    midColor: 0xff7b00,
    coreColor: 0xfff5b8,
    withLight: false,
    phase: 0.3,
  });
  h.flames.push(eruptionFlame);
  root.add(eruptionFlame.group);

  // Flanking Jagged Volcanic Crags & Sparse Mediterranean Island Scrub
  const crags: [number, number, number, number][] = [
    [-9.2, -4.6, 2.2, 4.0],
    [-9.6, 0.2, 1.9, 3.2],
    [-8.8, 4.4, 2.0, 3.5],
    [9.2, -4.6, 2.4, 4.2],
    [9.6, 0.2, 1.8, 3.0],
    [8.8, 4.4, 2.1, 3.6],
  ];
  for (const [cx, cz, rad, ht] of crags) {
    const rock = new THREE.Mesh(new THREE.ConeGeometry(rad, ht, 6), cx < 0 ? cragMat : scorchedMat);
    rock.position.set(cx, ht / 2 - 0.1, cz);
    rock.rotation.y = cx * 0.4;
    rock.castShadow = true;
    root.add(rock);
    // Patch of charred green coastal scrub on lower rock shelf
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), scrubMat);
    bush.position.set(cx * 0.88, 0.35, cz + 0.8);
    root.add(bush);
  }

  // Joseph's Crashed WWII Plane Wing / Tail Debris Easter Egg on lower-left crag
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.72, roughness: 0.38 });
  const planeDebris = new THREE.Group();
  planeDebris.position.set(-7.6, 0.42, 3.4);
  planeDebris.rotation.set(0.18, 0.55, -0.25);
  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 1.8, 8), metalMat);
  fuselage.rotation.z = Math.PI / 2;
  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.08, 2.3), metalMat);
  planeDebris.add(fuselage, wing);
  root.add(planeDebris);

  // 4 Glowing Magma Fissure Vents with GLSL Roaring Flames (2 dynamic lights!)
  const ventCoords: [number, number][] = [
    [-7.3, -2.8],
    [-7.3, 2.6],
    [7.3, -2.8],
    [7.3, 2.6],
  ];
  ventCoords.forEach(([vx, vz], i) => {
    const mound = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.78, 0.55, 8), cragMat);
    mound.position.set(vx, 0.25, vz);
    root.add(mound);

    const flame = createShaderFlame(vx, 0.48, vz, {
      scale: 1.38,
      outerColor: 0xe62400,
      midColor: 0xff8c1a,
      coreColor: 0xfff6c2,
      lightColor: 0xff5a14,
      lightIntensity: 6.2,
      lightDistance: 16,
      withLight: i === 0 || i === 3,
      phase: i * 1.6,
    });
    h.flames.push(flame);
    root.add(flame.group);
  });

  // Duel Zone Frame + GLSL Incandescent Magma Aura
  addDuelZoneFrame(root, 0xff5500, 0xfacc15, h.pulsers);
  const aura = createFloorAura(3.4, 0xff4500, 0xfacc15);
  aura.mesh.position.y = 0.17;
  root.add(aura.mesh);
  h.shaderUniforms.push(aura.uniforms);

  // GLSL Billowing Volcanic Ash / Heat Smoke Veil
  const ashVeil = createMistLayer(28, 18, 0.65, 0x453532, 0.18, 0.85, 0.25);
  h.shaderUniforms.push(ashVeil.uniforms);
  root.add(ashVeil.mesh);

  // Rising Incandescent Volcanic Embers & Falling Ash
  const orbTex = makeSpriteTexture('ORB');
  h.textures.push(orbTex);
  const embers = createParticleSystem(
    isMobile ? 95 : 190,
    0xff7b1a,
    0.34,
    { minX: -12, maxX: 12, minY: 0.1, maxY: 8.8, minZ: -8.0, maxZ: 7.5 },
    'RISE',
    orbTex,
    0.92,
  );
  const ash = createParticleSystem(
    isMobile ? 55 : 105,
    0x9ca3af,
    0.22,
    { minX: -12, maxX: 12, minY: 0.2, maxY: 8.5, minZ: -8.0, maxZ: 8.0 },
    'PETAL',
    orbTex,
    0.55,
  );
  h.particles.push(embers, ash);
  root.add(embers.points, ash.points);

  return h;
}

const ARENA_ENV_TINT: Record<BoardArenaId, number> = {
  'joestar-mansion': 0xff8a3d,
  'ogre-street': 0x6ea8fe,
  'windknights-lot': 0x9be2ff,
  'castillo-de-dio': 0xa855f7,
  'transatlantico-america': 0x38bdf8,
  'nueva-york': 0xf59e0b,
  'mexico-desert': 0xfde047,
  'roma-colosseum': 0xf43f5e,
  'venecia-canals': 0x06b6d4,
  'air-supplena': 0xfacc15,
  'hotel-gessler': 0x9bc7e6,
  'skeleton-heel-stone': 0x38bdf8,
  'isla-volcan': 0xff5500,
};

function buildArenaScene(arenaId: BoardArenaId, scene: THREE.Scene, isMobile: boolean): SceneHandles {
  switch (arenaId) {
    case 'joestar-mansion':
      return buildJoestarMansion(scene, isMobile);
    case 'ogre-street':
      return buildOgreStreet(scene, isMobile);
    case 'windknights-lot':
      return buildWindknightsLot(scene, isMobile);
    case 'castillo-de-dio':
      return buildCastilloDeDio(scene, isMobile);
    case 'transatlantico-america':
      return buildTransatlanticoAmerica(scene, isMobile);
    case 'nueva-york':
      return buildNuevaYork(scene, isMobile);
    case 'mexico-desert':
      return buildMexicoDesert(scene, isMobile);
    case 'roma-colosseum':
      return buildRomaColosseum(scene, isMobile);
    case 'venecia-canals':
      return buildVeneciaCanals(scene, isMobile);
    case 'air-supplena':
      return buildAirSupplena(scene, isMobile);
    case 'hotel-gessler':
      return buildHotelGessler(scene, isMobile);
    case 'skeleton-heel-stone':
      return buildSkeletonHeelStone(scene, isMobile);
    case 'isla-volcan':
      return buildIslaVolcan(scene, isMobile);
  }
}

export function ThreeBoardCanvas({ arenaId, onReady }: ThreeBoardCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const isMobile = /iPhone|iPad|Android/i.test(navigator.userAgent);
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: false,
        antialias: !isMobile,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    const width = host.clientWidth || window.innerWidth;
    const height = host.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1 : 1.35));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // All shadow-casting architecture is static -> bake shadow map ONCE on load (saves ~50% GPU!)
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const envTarget = buildStudioEnvironment(renderer, ARENA_ENV_TINT[arenaId]);
    scene.environment = envTarget.texture;

    // Fixed ~75 degree top-down 3D perspective camera (atan2(15.8, 4.23) = 75.01 deg)
    // Starts slightly elevated and cranes smoothly into the locked 75-deg framing over 1.15s
    const TARGET_CAM_Y = 15.8;
    const TARGET_CAM_Z = 4.23;
    const TARGET_FOV = 38;
    const INTRO_DURATION = 1.15;

    const camera = new THREE.PerspectiveCamera(TARGET_FOV + 3.2, width / height, 0.1, 100);
    camera.position.set(0, TARGET_CAM_Y + 2.8, TARGET_CAM_Z + 1.15);
    camera.lookAt(0, 0, 0);

    const handles = buildArenaScene(arenaId, scene, isMobile);
    handles.root.position.y = -1.1;
    handles.root.scale.setScalar(0.94);
    renderer.toneMappingExposure = 0.55;
    scene.add(handles.root);

    // Render initial frame (also bakes the static shadow map) before notifying UI to reveal
    renderer.render(scene, camera);
    let introDone = false;
    let readyNotified = false;
    const readyRaf = requestAnimationFrame(() => {
      if (!readyNotified) {
        readyNotified = true;
        onReadyRef.current?.();
      }
    });

    const onResize = () => {
      const w = host.clientWidth || window.innerWidth;
      const h = host.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let rafId = 0;
    let lastTs = performance.now();
    const startTs = lastTs;
    // Cap background 3D board to ~40 FPS (25ms) on desktop / ~30 FPS (33ms) on mobile for low GPU/battery usage
    const minFrameMs = isMobile ? 33 : 25;
    let isVisible = !document.hidden;

    const onVisibilityChange = () => {
      isVisible = !document.hidden;
      if (isVisible) {
        lastTs = performance.now();
        if (!rafId) rafId = requestAnimationFrame(animate);
      } else if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const animate = (now: number) => {
      if (!isVisible) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(animate);
      const rawMs = now - lastTs;
      if (rawMs < minFrameMs) return;
      const dt = Math.min(0.06, rawMs / 1000);
      const elapsed = (now - startTs) / 1000;
      lastTs = now;

      // 0. Smooth 3D world materialization & camera crane-in (locks permanently after INTRO_DURATION)
      if (!introDone) {
        const p = Math.min(1, elapsed / INTRO_DURATION);
        const ease = 1 - Math.pow(1 - p, 3);
        camera.position.set(
          0,
          TARGET_CAM_Y + (1 - ease) * 2.8,
          TARGET_CAM_Z + (1 - ease) * 1.15,
        );
        camera.fov = TARGET_FOV + (1 - ease) * 3.2;
        camera.updateProjectionMatrix();
        camera.lookAt(0, 0, 0);
        handles.root.position.y = -1.1 * (1 - ease);
        handles.root.scale.setScalar(0.94 + 0.06 * ease);
        renderer.toneMappingExposure = 0.55 + 0.61 * ease;
        if (p >= 1) {
          introDone = true;
          camera.position.set(0, TARGET_CAM_Y, TARGET_CAM_Z);
          camera.fov = TARGET_FOV;
          camera.updateProjectionMatrix();
          camera.lookAt(0, 0, 0);
          handles.root.position.y = 0;
          handles.root.scale.setScalar(1);
          renderer.toneMappingExposure = 1.16;
        }
      }

      // 1. Update GLSL Volumetric Flames & pulsing firelights
      for (const f of handles.flames) {
        f.uniforms.uTime.value = elapsed;
        if (f.light) {
          const flick =
            Math.sin(elapsed * 8.5 + f.phase) * 0.14 +
            Math.sin(elapsed * 17.3 + f.phase * 1.9) * 0.08;
          f.light.intensity = f.baseLightIntensity * (0.9 + flick);
        }
      }

      // 2. Update all scene GLSL shaders (puddles, auras, mist/sand veils)
      for (const u of handles.shaderUniforms) {
        u.uTime.value = elapsed;
      }

      // 3. Animate soft-sprite particle systems
      for (const ps of handles.particles) {
        const attr = ps.points.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = attr.array as Float32Array;
        const vel = ps.velocities;
        const b = ps.bounds;
        const count = arr.length / 3;
        for (let i = 0; i < count; i++) {
          const i3 = i * 3;
          let x = (arr[i3] ?? 0) + (vel[i3] ?? 0) * dt;
          let y = (arr[i3 + 1] ?? 0) + (vel[i3 + 1] ?? 0) * dt;
          let z = (arr[i3 + 2] ?? 0) + (vel[i3 + 2] ?? 0) * dt;
          if (ps.mode === 'PETAL') {
            x += Math.sin(elapsed * 2.2 + i) * 0.25 * dt;
          }
          if (y > b.maxY) {
            y = b.minY;
            x = b.minX + Math.random() * (b.maxX - b.minX);
            z = b.minZ + Math.random() * (b.maxZ - b.minZ);
          } else if (y < b.minY) {
            y = b.maxY;
            x = b.minX + Math.random() * (b.maxX - b.minX);
            z = b.minZ + Math.random() * (b.maxZ - b.minZ);
          }
          if (x > b.maxX) x = b.minX;
          if (x < b.minX) x = b.maxX;
          if (z > b.maxZ) z = b.minZ;
          if (z < b.minZ) z = b.maxZ;
          arr[i3] = x;
          arr[i3 + 1] = y;
          arr[i3 + 2] = z;
        }
        attr.needsUpdate = true;
      }

      // 4. Spinners (clockwork gears with Time-Stop pause)
      const timeStopPaused = elapsed % 9 > 7.4;
      for (const sp of handles.spinners) {
        if (sp.stutter && timeStopPaused) continue;
        const axis = sp.axis ?? 'z';
        sp.obj.rotation[axis] += sp.speed * dt;
      }

      // 5. Pulsing emissive materials
      for (const p of handles.pulsers) {
        if ('emissiveIntensity' in p.mat) {
          p.mat.emissiveIntensity = p.base + Math.sin(elapsed * p.speed + p.phase) * p.amp;
        }
      }

      // 6. Hovering / Bobbing objects (Red Stone of Aja, floating knives)
      for (const b of handles.bobbers) {
        b.obj.position.y = b.baseY + Math.sin(elapsed * b.speed + b.phase) * b.ampY;
        if (b.spinY) b.obj.rotation.y += b.spinY * dt;
      }

      // 7. Swaying sakura canopies
      for (const sw of handles.swayers) {
        sw.obj.rotation.z = Math.sin(elapsed * sw.speed + sw.phase) * sw.ampZ;
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(readyRaf);
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', onResize);
      handles.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
      for (const t of handles.textures) t.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, [arenaId]);

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    />
  );
}
