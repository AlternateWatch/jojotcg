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

function createToothedGear(
  innerRadius: number,
  outerRadius: number,
  teeth: number,
  thickness: number,
  mat: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(innerRadius, outerRadius, 36), mat);
  ring.rotation.x = -Math.PI / 2;
  group.add(ring);

  const toothGeo = new THREE.BoxGeometry(
    (outerRadius * Math.PI * 2) / (teeth * 2.3),
    thickness,
    outerRadius * 0.16,
  );
  for (let i = 0; i < teeth; i++) {
    const angle = (i / teeth) * Math.PI * 2;
    const t = new THREE.Mesh(toothGeo, mat);
    const r = outerRadius + outerRadius * 0.06;
    t.position.set(Math.cos(angle) * r, 0, Math.sin(angle) * r);
    t.rotation.y = -angle + Math.PI / 2;
    group.add(t);
  }
  return group;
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
// 3. COLISEO DE ROMA (Pillar Men Ruins & Red Stone of Aja · 1938)
// ============================================================================
function buildColosseumRuins(scene: THREE.Scene, isMobile: boolean): SceneHandles {
  const h = createEmptyHandles();
  const { root, flames, shaderUniforms, particles, pulsers, bobbers, textures } = h;

  scene.background = new THREE.Color(0x071011);
  scene.fog = new THREE.FogExp2(0x0c1a1b, 0.024);

  root.add(new THREE.AmbientLight(0x3a5650, 1.25));
  const moonLight = new THREE.DirectionalLight(0xd2ffee, 1.15);
  moonLight.position.set(6, 16, -6);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(isMobile ? 512 : 1024, isMobile ? 512 : 1024);
  root.add(moonLight);

  // PBR Travertine Roman Stone Floor + Bump
  const stoneTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, hh) => {
      ctx.fillStyle = '#292621';
      ctx.fillRect(0, 0, w, hh);
      ctx.strokeStyle = 'rgba(0,0,0,0.48)';
      ctx.lineWidth = 3;
      for (let y = 0; y < hh; y += 64) {
        for (let x = 0; x < w; x += 128) {
          const off = ((y / 64) % 2) * 64;
          ctx.fillStyle = (x + y) % 128 === 0 ? '#38342d' : '#2c2923';
          ctx.fillRect(x + off, y, 126, 62);
          ctx.strokeRect(x + off, y, 126, 62);
        }
      }
    },
    5,
    4,
  );
  const stoneBump = makeCanvasTexture(
    256,
    256,
    (ctx, w, hh) => {
      ctx.fillStyle = '#a0a0a0';
      ctx.fillRect(0, 0, w, hh);
      ctx.strokeStyle = '#141414';
      ctx.lineWidth = 4;
      for (let y = 0; y < hh; y += 32) {
        for (let x = 0; x < w; x += 64) {
          const off = ((y / 32) % 2) * 32;
          ctx.strokeRect(x + off, y, 64, 32);
        }
      }
    },
    5,
    4,
    false,
  );
  textures.push(stoneTex, stoneBump);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 24),
    new THREE.MeshStandardMaterial({
      map: stoneTex,
      bumpMap: stoneBump,
      bumpScale: 0.07,
      roughness: 0.78,
      metalness: 0.1,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  addDuelZoneFrame(root, 0x00e599, 0xf2c12e, pulsers);

  // GLSL Rotating Pillar Men Arcane Floor Aura
  const aura = createFloorAura(3.45, 0x00e599, 0x38bdf8);
  shaderUniforms.push(aura.uniforms);
  root.add(aura.mesh);

  // Red Stone of Aja Altar at upper center!
  const colMat = new THREE.MeshStandardMaterial({ color: 0xc6bba8, roughness: 0.65 });
  const darkMarbleMat = new THREE.MeshStandardMaterial({ color: 0x1d2626, roughness: 0.35, metalness: 0.35 });
  const ajaMat = new THREE.MeshStandardMaterial({
    color: 0xff1e42,
    emissive: 0xff1e42,
    emissiveIntensity: 1.0,
    roughness: 0.08,
    metalness: 0.4,
  });
  pulsers.push({ mat: ajaMat, base: 0.85, amp: 0.45, speed: 2.8, phase: 0 });

  const altar = new THREE.Group();
  altar.position.set(0, 0, -5.6);
  const altarStep = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.36, 1.9), darkMarbleMat);
  altarStep.position.y = 0.18;
  const altarPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 1.38, 8), colMat);
  altarPillar.position.y = 0.88;
  const ajaCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), ajaMat);
  ajaCrystal.position.y = 2.2;
  ajaCrystal.scale.set(0.85, 1.4, 0.85);
  const ajaLight = new THREE.PointLight(0xff2a55, 4.8, 11, 1.7);
  ajaLight.position.set(0, 2.25, 0.2);
  altar.add(altarStep, altarPillar, ajaCrystal, ajaLight);
  root.add(altar);
  bobbers.push({ obj: ajaCrystal, baseY: 2.2, ampY: 0.22, speed: 2.2, phase: 0, spinY: 1.15 });

  // 8 Ancient Roman Columns + Fallen Drum
  const bronzeMat = new THREE.MeshStandardMaterial({ color: 0xa07238, metalness: 0.88, roughness: 0.28 });
  for (const [cx, cz, ch] of [
    [-8.5, -4.8, 4.6],
    [-8.5, -1.6, 3.2],
    [-8.5, 1.6, 4.9],
    [-8.5, 4.8, 2.8],
    [8.5, -4.8, 3.9],
    [8.5, -1.6, 4.8],
    [8.5, 1.6, 3.0],
    [8.5, 4.8, 4.3],
  ] as [number, number, number][]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.54, ch, 16), colMat);
    col.position.set(cx, ch / 2, cz);
    col.castShadow = true;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.36, 1.3), colMat);
    base.position.set(cx, 0.18, cz);
    root.add(col, base);
    if (ch > 4.2) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.32, 1.34), colMat);
      cap.position.set(cx, ch + 0.16, cz);
      root.add(cap);
    }
  }
  const fallen = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 1.55, 14), colMat);
  fallen.rotation.z = Math.PI / 2;
  fallen.rotation.y = 0.45;
  fallen.position.set(-5.8, 0.44, -5.2);
  root.add(fallen);

  // 4 Bronze Tripod Braziers with GLSL Volumetric Roaring Fire
  const brazierCoords: [number, number][] = [
    [-6.9, -3.5],
    [-6.9, 3.5],
    [6.9, -3.5],
    [6.9, 3.5],
  ];
  brazierCoords.forEach(([bx, bz], i) => {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.34, 0.6, 12), bronzeMat);
    bowl.position.set(bx, 0.95, bz);
    bowl.castShadow = true;
    for (let leg = 0; leg < 3; leg++) {
      const a = (leg / 3) * Math.PI * 2;
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.0, 6), bronzeMat);
      l.position.set(bx + Math.cos(a) * 0.36, 0.48, bz + Math.sin(a) * 0.36);
      l.rotation.z = -Math.cos(a) * 0.2;
      l.rotation.x = Math.sin(a) * 0.2;
      root.add(l);
    }
    root.add(bowl);

    const flame = createShaderFlame(bx, 1.18, bz, {
      scale: 1.35,
      outerColor: 0xff4d00,
      midColor: 0xffb703,
      coreColor: 0xe6fff5,
      lightColor: 0xff8833,
      lightIntensity: 5.8,
      lightDistance: 16,
      withLight: i === 0 || i === 3,
      phase: i * 1.5,
    });
    flames.push(flame);
    root.add(flame.group);
  });

  // Soft Glowing Emerald Ancient Dust Motes
  const orbTex = makeSpriteTexture('ORB');
  textures.push(orbTex);
  const dust = createParticleSystem(
    isMobile ? 65 : 120,
    0x5eead4,
    0.32,
    { minX: -11.5, maxX: 11.5, minY: 0.2, maxY: 7.0, minZ: -7.5, maxZ: 7.5 },
    'FLOAT',
    orbTex,
    0.82,
  );
  particles.push(dust);
  root.add(dust.points);

  return h;
}

// ============================================================================
// 4. DESIERTO DE EL CAIRO (Egyptian Dunes, Pyramids & Sandstorm · 1988)
// ============================================================================
function buildCairoDesert(scene: THREE.Scene, isMobile: boolean): SceneHandles {
  const h = createEmptyHandles();
  const { root, flames, shaderUniforms, particles, pulsers, textures } = h;

  scene.background = new THREE.Color(0x1b1008);
  scene.fog = new THREE.FogExp2(0x2b190b, 0.023);

  root.add(new THREE.AmbientLight(0x7c512a, 1.32));
  const sunLight = new THREE.DirectionalLight(0xffcf70, 1.45);
  sunLight.position.set(-8, 14, -5);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(isMobile ? 512 : 1024, isMobile ? 512 : 1024);
  root.add(sunLight);

  // Rippled Desert Sand Texture + Bump
  const sandTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, hh) => {
      ctx.fillStyle = '#5e3d1e';
      ctx.fillRect(0, 0, w, hh);
      for (let y = 0; y < hh; y += 16) {
        ctx.strokeStyle = y % 32 === 0 ? 'rgba(242,193,46,0.2)' : 'rgba(40,20,8,0.24)';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(w * 0.25, y + 6, w * 0.75, y - 6, w, y);
        ctx.stroke();
      }
    },
    5,
    4,
  );
  textures.push(sandTex);

  // Sculpted 3D Undulating Sand Dunes
  const floorGeo = new THREE.PlaneGeometry(38, 26, 40, 28);
  const posAttr = floorGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const outsideCenter = Math.max(0, Math.abs(x) - 6.8) + Math.max(0, Math.abs(y) - 4.1);
    const dune =
      outsideCenter > 0
        ? Math.min(1.9, outsideCenter * 0.23) * (0.6 + 0.4 * Math.sin(x * 0.55 + y * 0.45))
        : 0;
    posAttr.setZ(i, dune);
  }
  floorGeo.computeVertexNormals();
  const floor = new THREE.Mesh(
    floorGeo,
    new THREE.MeshStandardMaterial({
      map: sandTex,
      bumpMap: sandTex,
      bumpScale: 0.05,
      roughness: 0.9,
      metalness: 0.04,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  const slabMat = new THREE.MeshStandardMaterial({ color: 0x482f1a, roughness: 0.85 });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(12.9, 0.12, 7.7), slabMat);
  slab.position.y = 0.02;
  slab.receiveShadow = true;
  root.add(slab);

  addDuelZoneFrame(root, 0xf2c12e, 0xff922b, pulsers);
  const aura = createFloorAura(2.6, 0xf2c12e, 0xff922b);
  shaderUniforms.push(aura.uniforms);
  root.add(aura.mesh);

  const obeliskMat = new THREE.MeshStandardMaterial({ color: 0x8f663b, roughness: 0.72 });
  const pyramidMat = new THREE.MeshStandardMaterial({ color: 0x7a542d, roughness: 0.84 });
  const glyphMat = new THREE.MeshStandardMaterial({
    color: 0xf2c12e,
    emissive: 0xf2c12e,
    emissiveIntensity: 0.65,
    metalness: 0.78,
    roughness: 0.24,
  });
  pulsers.push({ mat: glyphMat, base: 0.55, amp: 0.38, speed: 2.0, phase: 0.5 });

  // Twin Giza Pyramids
  const pyr1 = new THREE.Mesh(new THREE.ConeGeometry(2.7, 3.0, 4), pyramidMat);
  pyr1.rotation.y = Math.PI / 4;
  pyr1.position.set(-10.2, 1.5, -7.2);
  const pyr2 = new THREE.Mesh(new THREE.ConeGeometry(2.2, 2.4, 4), pyramidMat);
  pyr2.rotation.y = Math.PI / 4;
  pyr2.position.set(10.0, 1.2, -7.0);
  root.add(pyr1, pyr2);

  // 4 Tall Obelisks with Glowing Hieroglyph Strips
  for (const [ox, oz] of [
    [-8.1, -4.2],
    [-8.1, 4.2],
    [8.1, -4.2],
    [8.1, 4.2],
  ] as [number, number][]) {
    const ob = new THREE.Group();
    ob.position.set(ox, 0, oz);
    const ped = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.46, 1.32), obeliskMat);
    ped.position.y = 0.23;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.6, 4.6, 4), obeliskMat);
    shaft.rotation.y = Math.PI / 4;
    shaft.position.y = 2.5;
    shaft.castShadow = true;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.84, 4), glyphMat);
    tip.rotation.y = Math.PI / 4;
    tip.position.y = 5.2;
    const band1 = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.14, 0.76), glyphMat);
    band1.position.y = 2.1;
    const band2 = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.14, 0.64), glyphMat);
    band2.position.y = 3.25;
    ob.add(ped, shaft, tip, band1, band2);
    root.add(ob);
  }

  // 4 Desert Torches with GLSL Fire
  const torchCoords: [number, number][] = [
    [-7.1, -1.6],
    [-7.1, 1.6],
    [7.1, -1.6],
    [7.1, 1.6],
  ];
  torchCoords.forEach(([tx, tz], i) => {
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 1.75, 6), obeliskMat);
    stand.position.set(tx, 0.875, tz);
    stand.castShadow = true;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.06, 6, 12), glyphMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(tx, 1.75, tz);
    root.add(stand, rim);

    const flame = createShaderFlame(tx, 1.7, tz, {
      scale: 1.15,
      outerColor: 0xff4d00,
      midColor: 0xffb703,
      coreColor: 0xfff8d6,
      lightColor: 0xffa23a,
      lightIntensity: 5.5,
      lightDistance: 15,
      withLight: i === 0 || i === 3,
      phase: i * 1.4,
    });
    flames.push(flame);
    root.add(flame.group);
  });

  // GLSL Sweeping Golden Sand Veil + Wind-Driven Sand Grains
  const sandVeil = createMistLayer(28, 18, 0.55, 0xf2c12e, 0.14, 1.4, 0.35);
  shaderUniforms.push(sandVeil.uniforms);
  root.add(sandVeil.mesh);

  const orbTex = makeSpriteTexture('ORB');
  textures.push(orbTex);
  const sandstorm = createParticleSystem(
    isMobile ? 110 : 210,
    0xf5cf76,
    0.26,
    { minX: -13, maxX: 13, minY: 0.2, maxY: 6.0, minZ: -8.5, maxZ: 8.5 },
    'SAND',
    orbTex,
    0.6,
  );
  particles.push(sandstorm);
  root.add(sandstorm.points);

  return h;
}

// ============================================================================
// 5. MANSIÓN DE DIO (The World Time-Stop Clockwork, Coffin & Violet Flames)
// ============================================================================
function buildDioMansion(scene: THREE.Scene, isMobile: boolean): SceneHandles {
  const h = createEmptyHandles();
  const { root, flames, shaderUniforms, particles, spinners, pulsers, bobbers, textures } = h;

  scene.background = new THREE.Color(0x0a0514);
  scene.fog = new THREE.FogExp2(0x130820, 0.026);

  root.add(new THREE.AmbientLight(0x522e78, 1.28));
  const goldLight = new THREE.DirectionalLight(0xf2c12e, 1.25);
  goldLight.position.set(0, 16, 6);
  goldLight.castShadow = true;
  goldLight.shadow.mapSize.set(isMobile ? 512 : 1024, isMobile ? 512 : 1024);
  root.add(goldLight);

  // High-gloss Obsidian & Gold Marble Checkerboard
  const checkerTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, _hh) => {
      const cells = 4;
      const sz = w / cells;
      for (let y = 0; y < cells; y++) {
        for (let x = 0; x < cells; x++) {
          ctx.fillStyle = (x + y) % 2 === 0 ? '#120a1d' : '#241438';
          ctx.fillRect(x * sz, y * sz, sz, sz);
          ctx.strokeStyle = 'rgba(242,193,46,0.28)';
          ctx.lineWidth = 3;
          ctx.strokeRect(x * sz + 2, y * sz + 2, sz - 4, sz - 4);
        }
      }
    },
    5,
    3.5,
  );
  textures.push(checkerTex);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 24),
    new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.2, metalness: 0.58 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  addDuelZoneFrame(root, 0xf2c12e, 0xa855f7, pulsers);

  // GLSL Time-Stop Golden-Violet Floor Aura (stutters with Za Warudo!)
  const timeAura = createFloorAura(3.4, 0xf2c12e, 0xa855f7, true);
  shaderUniforms.push(timeAura.uniforms);
  root.add(timeAura.mesh);

  // 3D Interlocking Golden Toothed Clockwork Gears + Stuttering Clock Hand
  const gearMat = new THREE.MeshStandardMaterial({
    color: 0xf2c12e,
    emissive: 0xf2c12e,
    emissiveIntensity: 0.35,
    metalness: 0.92,
    roughness: 0.18,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
  });
  const innerGear = createToothedGear(1.75, 2.02, 16, 0.04, gearMat);
  innerGear.position.y = 0.032;
  const outerGear = createToothedGear(2.85, 3.12, 24, 0.04, gearMat);
  outerGear.position.y = 0.028;
  root.add(innerGear, outerGear);
  spinners.push(
    { obj: innerGear, speed: 0.26, axis: 'y', stutter: true },
    { obj: outerGear, speed: -0.16, axis: 'y', stutter: true },
  );

  const clockPivot = new THREE.Group();
  clockPivot.position.y = 0.038;
  const handMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.085, 0.03, 2.65),
    new THREE.MeshBasicMaterial({ color: 0xf2c12e, transparent: true, opacity: 0.48 }),
  );
  handMesh.position.z = -1.32;
  clockPivot.add(handMesh);
  root.add(clockPivot);
  spinners.push({ obj: clockPivot, speed: -0.46, axis: 'y', stutter: true });

  // DIO's Black-and-Gold Coffin on a Crimson-Trimmed Dais
  const obsMat = new THREE.MeshStandardMaterial({ color: 0x160e22, metalness: 0.78, roughness: 0.2 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf2c12e, metalness: 0.95, roughness: 0.16 });
  const crimsonMat = new THREE.MeshStandardMaterial({ color: 0x6b0f26, roughness: 0.82 });

  const dais = new THREE.Group();
  dais.position.set(0, 0, -5.6);
  const daisStep = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.38, 2.2), obsMat);
  daisStep.position.y = 0.19;
  const daisTrim = new THREE.Mesh(new THREE.BoxGeometry(5.3, 0.08, 2.3), goldMat);
  daisTrim.position.y = 0.4;
  const coffinBody = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.74, 1.08), obsMat);
  coffinBody.position.y = 0.78;
  coffinBody.castShadow = true;
  const coffinLid = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.12, 1.15), goldMat);
  coffinLid.position.y = 1.18;
  const coffinCross = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.06, 0.18), crimsonMat);
  coffinCross.position.y = 1.26;
  dais.add(daisStep, daisTrim, coffinBody, coffinLid, coffinCross);
  root.add(dais);

  // Floating Metallic Silver Knives Frozen Mid-Air
  const knifeMat = new THREE.MeshStandardMaterial({ color: 0xf3f4f6, metalness: 0.98, roughness: 0.1 });
  const knifeSpots: [number, number, number][] = [
    [-6.3, 1.8, -0.45],
    [-6.05, 2.25, 0.45],
    [6.3, 1.8, -0.45],
    [6.05, 2.25, 0.45],
  ];
  knifeSpots.forEach(([kx, ky, kz], i) => {
    const knife = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.72, 4), knifeMat);
    knife.position.set(kx, ky, kz);
    knife.rotation.z = kx < 0 ? -Math.PI / 2 : Math.PI / 2;
    root.add(knife);
    bobbers.push({ obj: knife, baseY: ky, ampY: 0.18, speed: 2.0, phase: i * 1.3 });
  });

  // 4 Tall Gothic Candelabras with GLSL Violet-Gold Stand Flames
  const candelabras: [number, number][] = [
    [-7.7, -3.5],
    [-7.7, 3.5],
    [7.7, -3.5],
    [7.7, 3.5],
  ];
  candelabras.forEach(([cx, cz], i) => {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.58, 0.42, 8), obsMat);
    base.position.set(cx, 0.21, cz);
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 3.35, 8), obsMat);
    pillar.position.set(cx, 1.82, cz);
    pillar.castShadow = true;
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.28, 0.24, 8), goldMat);
    dish.position.set(cx, 3.55, cz);
    root.add(base, pillar, dish);

    const flame = createShaderFlame(cx, 3.6, cz, {
      scale: 1.25,
      outerColor: 0x9333ea,
      midColor: 0xf2c12e,
      coreColor: 0xffffff,
      lightColor: 0xc084fc,
      lightIntensity: 6.0,
      lightDistance: 16.5,
      withLight: i === 0 || i === 3,
      phase: i * 1.6,
    });
    flames.push(flame);
    root.add(flame.group);
  });

  // Soft Glowing Golden & Violet Stand Aura Orbs
  const orbTex = makeSpriteTexture('ORB');
  textures.push(orbTex);
  const goldMotes = createParticleSystem(
    isMobile ? 65 : 120,
    0xf2c12e,
    0.34,
    { minX: -11.5, maxX: 11.5, minY: 0.2, maxY: 8.0, minZ: -7.5, maxZ: 7.5 },
    'RISE',
    orbTex,
    0.86,
  );
  const violetMotes = createParticleSystem(
    isMobile ? 45 : 80,
    0xc084fc,
    0.28,
    { minX: -11, maxX: 11, minY: 0.2, maxY: 7.0, minZ: -7, maxZ: 7 },
    'FLOAT',
    orbTex,
    0.76,
  );
  particles.push(goldMotes, violetMotes);
  root.add(goldMotes.points, violetMotes.points);

  return h;
}

// ============================================================================
// 6. MORIOH-CHO (Bizarre Golden Summer Plaza, Torii & Sakura Trees · 1999)
// ============================================================================
function buildMoriohTown(scene: THREE.Scene, isMobile: boolean): SceneHandles {
  const h = createEmptyHandles();
  const { root, flames, shaderUniforms, particles, pulsers, swayers, textures } = h;

  scene.background = new THREE.Color(0x1f1328);
  scene.fog = new THREE.FogExp2(0x2d1c38, 0.022);

  root.add(new THREE.AmbientLight(0x986ea2, 1.38));
  const goldenSun = new THREE.DirectionalLight(0xffe082, 1.38);
  goldenSun.position.set(6, 16, 5);
  goldenSun.castShadow = true;
  goldenSun.shadow.mapSize.set(isMobile ? 512 : 1024, isMobile ? 512 : 1024);
  root.add(goldenSun);

  // Stylized Morioh-cho Diamond Plaza Texture
  const plazaTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, hh) => {
      ctx.fillStyle = '#2d2038';
      ctx.fillRect(0, 0, w, hh);
      const step = 64;
      for (let y = 0; y < hh; y += step) {
        for (let x = 0; x < w; x += step) {
          ctx.fillStyle = ((x + y) / step) % 2 === 0 ? '#3c284d' : '#2b1d37';
          ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
          ctx.strokeStyle = 'rgba(244,114,182,0.18)';
          ctx.strokeRect(x + 2, y + 2, step - 4, step - 4);
        }
      }
      ctx.strokeStyle = 'rgba(253,224,71,0.22)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(w / 2, 24);
      ctx.lineTo(w - 24, hh / 2);
      ctx.lineTo(w / 2, hh - 24);
      ctx.lineTo(24, hh / 2);
      ctx.closePath();
      ctx.stroke();
    },
    5,
    3.5,
  );
  textures.push(plazaTex);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 24),
    new THREE.MeshStandardMaterial({ map: plazaTex, roughness: 0.56, metalness: 0.14 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  addDuelZoneFrame(root, 0xf472b6, 0xfde047, pulsers);
  const aura = createFloorAura(2.5, 0xf472b6, 0xfde047);
  shaderUniforms.push(aura.uniforms);
  root.add(aura.mesh);

  // Vermilion Japanese Torii Gate Archway
  const toriiRedMat = new THREE.MeshStandardMaterial({ color: 0xd92638, roughness: 0.42 });
  const toriiBlackMat = new THREE.MeshStandardMaterial({ color: 0x17141d, roughness: 0.5, metalness: 0.25 });
  const torii = new THREE.Group();
  torii.position.set(0, 0, -5.8);
  for (const tx of [-2.2, 2.2]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.27, 4.3, 12), toriiRedMat);
    col.position.set(tx, 2.15, 0);
    col.castShadow = true;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.46, 12), toriiBlackMat);
    base.position.set(tx, 0.23, 0);
    torii.add(col, base);
  }
  const lowerBeam = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.26, 0.34), toriiRedMat);
  lowerBeam.position.set(0, 3.5, 0);
  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.38, 0.54), toriiRedMat);
  topBeam.position.set(0, 4.3, 0);
  const topCap = new THREE.Mesh(new THREE.BoxGeometry(6.7, 0.14, 0.6), toriiBlackMat);
  topCap.position.set(0, 4.54, 0);
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.74, 0.18), toriiBlackMat);
  plaque.position.set(0, 3.9, 0.08);
  torii.add(lowerBeam, topBeam, topCap, plaque);
  root.add(torii);

  // 2 Lush Swaying 3D Sakura Trees
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a2f24, roughness: 0.88 });
  const blossomMat = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.68 });
  const blossomMat2 = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.72 });
  [
    [-8.6, -4.8],
    [8.6, -4.8],
  ].forEach(([tx, tz], i) => {
    const tree = new THREE.Group();
    tree.position.set(tx!, 0, tz!);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 3.25, 10), trunkMat);
    trunk.position.y = 1.62;
    trunk.castShadow = true;
    const canopy = new THREE.Group();
    canopy.position.y = 3.25;
    const puff1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4, 1), blossomMat);
    const puff2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 1), blossomMat2);
    puff2.position.set(0.88, 0.35, 0.38);
    const puff3 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.98, 1), blossomMat);
    puff3.position.set(-0.82, 0.25, -0.28);
    canopy.add(puff1, puff2, puff3);
    tree.add(trunk, canopy);
    root.add(tree);
    swayers.push({ obj: canopy, ampZ: 0.055, speed: 1.35, phase: i * 1.9 });
  });

  // 4 Glowing Stone Lanterns (Tōrō)
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xdccce3, roughness: 0.55 });
  const pinkGoldMat = new THREE.MeshStandardMaterial({
    color: 0xf472b6,
    emissive: 0xf472b6,
    emissiveIntensity: 0.45,
    metalness: 0.48,
  });
  pulsers.push({ mat: pinkGoldMat, base: 0.4, amp: 0.24, speed: 1.8, phase: 0 });

  const lanterns: [number, number][] = [
    [-7.8, -1.6],
    [-7.8, 3.4],
    [7.8, -1.6],
    [7.8, 3.4],
  ];
  lanterns.forEach(([lx, lz], i) => {
    const g = new THREE.Group();
    g.position.set(lx, 0, lz);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.42, 0.94), stoneMat);
    base.position.y = 0.21;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 2.2, 8), stoneMat);
    post.position.y = 1.4;
    post.castShadow = true;
    const lanternBox = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.68, 0.68), pinkGoldMat);
    lanternBox.position.y = 2.75;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.74, 0.5, 4), stoneMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 3.34;
    g.add(base, post, lanternBox, roof);
    if (i === 0 || i === 3) {
      const light = new THREE.PointLight(0xffb3d9, 4.4, 14, 1.7);
      light.position.set(0, 2.8, 0);
      g.add(light);
    }
    root.add(g);

    const flame = createShaderFlame(lx, 2.52, lz, {
      scale: 0.5,
      outerColor: 0xf472b6,
      midColor: 0xfde047,
      coreColor: 0xffffff,
      withLight: false,
      phase: i * 1.3,
    });
    flames.push(flame);
    root.add(flame.group);
  });

  // True Curved Petal-Shaped Cherry Blossoms + Soft Golden Summer Sparkles
  const petalTex = makeSpriteTexture('PETAL');
  const orbTex = makeSpriteTexture('ORB');
  textures.push(petalTex, orbTex);
  const petals = createParticleSystem(
    isMobile ? 80 : 150,
    0xf9a8d4,
    0.42,
    { minX: -12.5, maxX: 12.5, minY: 0.2, maxY: 9.5, minZ: -8.5, maxZ: 8.5 },
    'PETAL',
    petalTex,
    0.9,
  );
  const sparkles = createParticleSystem(
    isMobile ? 45 : 85,
    0xfde047,
    0.26,
    { minX: -11.5, maxX: 11.5, minY: 0.2, maxY: 7.0, minZ: -7.5, maxZ: 7.5 },
    'FLOAT',
    orbTex,
    0.78,
  );
  particles.push(petals, sparkles);
  root.add(petals.points, sparkles.points);

  return h;
}

const ARENA_ENV_TINT: Record<BoardArenaId, number> = {
  'joestar-mansion': 0xff8a3d,
  'ogre-street': 0x6ea8fe,
  'windknights-lot': 0x9be2ff,
  'colosseum-ruins': 0x45e5b0,
  'cairo-desert': 0xffcf70,
  'dio-mansion': 0xc084fc,
  'morioh-town': 0xf9a8d4,
};

function buildArenaScene(arenaId: BoardArenaId, scene: THREE.Scene, isMobile: boolean): SceneHandles {
  switch (arenaId) {
    case 'joestar-mansion':
      return buildJoestarMansion(scene, isMobile);
    case 'ogre-street':
      return buildOgreStreet(scene, isMobile);
    case 'windknights-lot':
      return buildWindknightsLot(scene, isMobile);
    case 'colosseum-ruins':
      return buildColosseumRuins(scene, isMobile);
    case 'cairo-desert':
      return buildCairoDesert(scene, isMobile);
    case 'dio-mansion':
      return buildDioMansion(scene, isMobile);
    case 'morioh-town':
      return buildMoriohTown(scene, isMobile);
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
