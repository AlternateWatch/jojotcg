import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { BoardArenaId } from '../../data/boardArenas';

interface ThreeBoardCanvasProps {
  arenaId: BoardArenaId;
}

interface AnimatedFlame {
  group: THREE.Group;
  core: THREE.Mesh;
  mid: THREE.Mesh;
  outer: THREE.Mesh;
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

interface RippleHandle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  phase: number;
  speed: number;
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
  particles: ParticleSystemHandle[];
  spinners: { obj: THREE.Object3D; speed: number; axis?: 'x' | 'y' | 'z'; stutter?: boolean }[];
  pulsers: {
    mat: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
    base: number;
    amp: number;
    speed: number;
    phase: number;
  }[];
  drifters: { obj: THREE.Object3D; baseX: number; ampX: number; speed: number; phase: number }[];
  ripples: RippleHandle[];
  bobbers: BobberHandle[];
  swayers: SwayerHandle[];
  textures: THREE.Texture[];
}

function createEmptyHandles(): SceneHandles {
  return {
    root: new THREE.Group(),
    flames: [],
    particles: [],
    spinners: [],
    pulsers: [],
    drifters: [],
    ripples: [],
    bobbers: [],
    swayers: [],
    textures: [],
  };
}

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1,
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
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFlameCluster(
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
  const group = new THREE.Group();
  group.position.set(x, y, z);

  const outerGeo = new THREE.ConeGeometry(0.4 * scale, 1.2 * scale, 8);
  outerGeo.translate(0, 0.58 * scale, 0);
  const outerMat = new THREE.MeshBasicMaterial({
    color: options.outerColor ?? 0xff4500,
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const outer = new THREE.Mesh(outerGeo, outerMat);

  const midGeo = new THREE.ConeGeometry(0.26 * scale, 0.92 * scale, 7);
  midGeo.translate(0, 0.45 * scale, 0);
  const midMat = new THREE.MeshBasicMaterial({
    color: options.midColor ?? 0xff9d00,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const mid = new THREE.Mesh(midGeo, midMat);

  const coreGeo = new THREE.ConeGeometry(0.14 * scale, 0.58 * scale, 6);
  coreGeo.translate(0, 0.28 * scale, 0);
  const coreMat = new THREE.MeshBasicMaterial({
    color: options.coreColor ?? 0xfff5c0,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);

  group.add(outer, mid, core);

  let light: THREE.PointLight | undefined;
  const baseLightIntensity = options.lightIntensity ?? 4.6;
  if (options.withLight !== false) {
    light = new THREE.PointLight(
      options.lightColor ?? 0xff7b29,
      baseLightIntensity,
      options.lightDistance ?? 12,
      1.6,
    );
    light.position.set(0, 0.85 * scale, 0);
    group.add(light);
  }

  return {
    group,
    core,
    mid,
    outer,
    light,
    baseLightIntensity,
    phase: options.phase ?? Math.random() * Math.PI * 2,
  };
}

function createParticleSystem(
  count: number,
  color: number,
  size: number,
  bounds: ParticleSystemHandle['bounds'],
  mode: ParticleSystemHandle['mode'],
  opacity = 0.85,
): ParticleSystemHandle {
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = bounds.minX + Math.random() * (bounds.maxX - bounds.minX);
    positions[i * 3 + 1] = bounds.minY + Math.random() * (bounds.maxY - bounds.minY);
    positions[i * 3 + 2] = bounds.minZ + Math.random() * (bounds.maxZ - bounds.minZ);
    if (mode === 'RISE') {
      velocities[i * 3] = (Math.random() - 0.5) * 0.5;
      velocities[i * 3 + 1] = 0.9 + Math.random() * 1.5;
      velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.5;
    } else if (mode === 'RAIN') {
      velocities[i * 3] = -2.0;
      velocities[i * 3 + 1] = -(12 + Math.random() * 7);
      velocities[i * 3 + 2] = 0.9;
    } else if (mode === 'SAND') {
      velocities[i * 3] = 3.0 + Math.random() * 2.4;
      velocities[i * 3 + 1] = (Math.random() - 0.5) * 0.3;
      velocities[i * 3 + 2] = 0.65 + Math.random() * 0.8;
    } else if (mode === 'PETAL') {
      velocities[i * 3] = 0.55 + Math.random() * 0.75;
      velocities[i * 3 + 1] = -(0.38 + Math.random() * 0.45);
      velocities[i * 3 + 2] = 0.25 + Math.random() * 0.48;
    } else {
      velocities[i * 3] = (Math.random() - 0.5) * 0.3;
      velocities[i * 3 + 1] = 0.2 + Math.random() * 0.38;
      velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.3;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color,
    size,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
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
    metalness: 0.75,
    roughness: 0.28,
  });
  pulsers.push({ mat: frameMat, base: 0.34, amp: 0.14, speed: 1.6, phase: 0 });

  const w = 12.6;
  const d = 7.4;
  const barThickness = 0.09;
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, barThickness), frameMat);
  topBar.position.set(0, 0.04, -d / 2);
  const botBar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, barThickness), frameMat);
  botBar.position.set(0, 0.04, d / 2);
  const leftBar = new THREE.Mesh(new THREE.BoxGeometry(barThickness, 0.06, d), frameMat);
  leftBar.position.set(-w / 2, 0.04, 0);
  const rightBar = new THREE.Mesh(new THREE.BoxGeometry(barThickness, 0.06, d), frameMat);
  rightBar.position.set(w / 2, 0.04, 0);

  // Corner brass/accent finials
  const cornerGeo = new THREE.OctahedronGeometry(0.18, 0);
  const corners: [number, number][] = [
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [-w / 2, d / 2],
    [w / 2, d / 2],
  ];
  for (const [cx, cz] of corners) {
    const c = new THREE.Mesh(cornerGeo, frameMat);
    c.position.set(cx, 0.12, cz);
    root.add(c);
  }

  const dividerMat = new THREE.MeshBasicMaterial({
    color: secondaryHex,
    transparent: true,
    opacity: 0.34,
  });
  const divider = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.4, 0.055), dividerMat);
  divider.rotation.x = -Math.PI / 2;
  divider.position.set(0, 0.032, 0);

  const ringMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.3, 48), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.034, 0);

  root.add(topBar, botBar, leftBar, rightBar, divider, ring);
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
function buildJoestarMansion(scene: THREE.Scene): SceneHandles {
  const h = createEmptyHandles();
  const { root, flames, particles, pulsers, textures } = h;

  scene.background = new THREE.Color(0x140706);
  scene.fog = new THREE.FogExp2(0x1f0a07, 0.025);

  root.add(new THREE.AmbientLight(0x5a281c, 1.35));
  const dirLight = new THREE.DirectionalLight(0xffb570, 1.2);
  dirLight.position.set(5, 16, 7);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(1024, 1024);
  dirLight.shadow.camera.left = -13;
  dirLight.shadow.camera.right = 13;
  dirLight.shadow.camera.top = 10;
  dirLight.shadow.camera.bottom = -10;
  root.add(dirLight);

  // Rich Victorian Mahogany Floorboards
  const woodTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, hh) => {
      ctx.fillStyle = '#24110b';
      ctx.fillRect(0, 0, w, hh);
      const planks = 8;
      const ph = hh / planks;
      for (let i = 0; i < planks; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#2e160e' : '#210f09';
        ctx.fillRect(0, i * ph, w, ph - 2);
        ctx.strokeStyle = 'rgba(0,0,0,0.52)';
        ctx.lineWidth = 2;
        ctx.strokeRect(0, i * ph, w, ph);
        ctx.strokeStyle = 'rgba(255,180,110,0.06)';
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
  textures.push(woodTex);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 24),
    new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.68, metalness: 0.14 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  // Ornate Crimson-and-Gold Carpet with Joestar Star Crest
  const carpetTex = makeCanvasTexture(512, 512, (ctx, w, hh) => {
    ctx.fillStyle = '#5e0e1a';
    ctx.fillRect(0, 0, w, hh);
    ctx.strokeStyle = '#d4a238';
    ctx.lineWidth = 18;
    ctx.strokeRect(18, 18, w - 36, hh - 36);
    ctx.strokeStyle = '#f2c12e';
    ctx.lineWidth = 4;
    ctx.strokeRect(42, 42, w - 84, hh - 84);
    ctx.strokeStyle = 'rgba(242,193,46,0.2)';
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
    // Center Joestar 5-point Star Crest
    ctx.save();
    ctx.translate(w / 2, hh / 2);
    ctx.fillStyle = 'rgba(242,193,46,0.22)';
    ctx.strokeStyle = 'rgba(242,193,46,0.55)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 78 : 34;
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
    new THREE.MeshStandardMaterial({ map: carpetTex, roughness: 0.88, metalness: 0.06 }),
  );
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.y = 0.015;
  carpet.receiveShadow = true;
  root.add(carpet);

  addDuelZoneFrame(root, 0xf2c12e, 0xff7b29, pulsers);

  const marbleMat = new THREE.MeshStandardMaterial({ color: 0xddd0bc, roughness: 0.42, metalness: 0.1 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x3a1c12, roughness: 0.72 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe0ac3c, roughness: 0.28, metalness: 0.82 });
  const crimsonMat = new THREE.MeshStandardMaterial({ color: 0x7a1222, roughness: 0.85 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x3b2c27, roughness: 0.88 });

  // Grand Victorian Staircase rising along upper edge (z = -5.4)
  for (let s = 0; s < 5; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(10.5 - s * 0.4, 0.28, 0.55), darkWoodMat);
    step.position.set(0, 0.14 + s * 0.26, -4.65 - s * 0.48);
    step.castShadow = true;
    step.receiveShadow = true;
    const runner = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.3, 0.57), crimsonMat);
    runner.position.set(0, 0.15 + s * 0.26, -4.65 - s * 0.48);
    root.add(step, runner);
  }
  // Staircase Balustrade Posts with Gold Finials
  for (const bx of [-4.8, 4.8]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.5, 0.32), darkWoodMat);
    post.position.set(bx, 0.75, -4.45);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), goldMat);
    finial.position.set(bx, 1.62, -4.45);
    root.add(post, finial);
  }

  // Iconic Winged Goddess Statue on the upper landing
  const goddessGroup = new THREE.Group();
  goddessGroup.position.set(0, 1.4, -6.4);
  const gPedestal = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.9, 1.5), marbleMat);
  gPedestal.position.y = 0.45;
  const gBody = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 1.5, 10), marbleMat);
  gBody.position.y = 1.65;
  const gHead = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), marbleMat);
  gHead.position.y = 2.55;
  const wingGeo = new THREE.BoxGeometry(0.9, 1.2, 0.12);
  const leftWing = new THREE.Mesh(wingGeo, marbleMat);
  leftWing.position.set(-0.58, 2.0, -0.15);
  leftWing.rotation.z = 0.35;
  const rightWing = new THREE.Mesh(wingGeo, marbleMat);
  rightWing.position.set(0.58, 2.0, -0.15);
  rightWing.rotation.z = -0.35;
  const spear = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.6, 6), goldMat);
  spear.position.set(0.55, 2.1, 0.25);
  spear.rotation.z = -0.22;
  goddessGroup.add(gPedestal, gBody, gHead, leftWing, rightWing, spear);
  root.add(goddessGroup);

  // 6 Fluted Victorian Marble Pillars on the flanks
  const pillarCoords: [number, number][] = [
    [-8.3, -4.6],
    [-8.3, 0],
    [-8.3, 4.6],
    [8.3, -4.6],
    [8.3, 0],
    [8.3, 4.6],
  ];
  for (const [px, pz] of pillarCoords) {
    const pGroup = new THREE.Group();
    pGroup.position.set(px, 0, pz);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.42, 1.2), marbleMat);
    base.position.y = 0.21;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.46, 4.4, 14), marbleMat);
    shaft.position.y = 2.4;
    shaft.castShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.34, 1.25), goldMat);
    cap.position.y = 4.65;
    pGroup.add(base, shaft, cap);
    root.add(pGroup);
  }

  // Grand Stone Fireplaces on Left & Right with Mantels, Logs & Roaring Fire
  const hearthSpots: [number, number, number][] = [
    [-7.7, 0, -2.3],
    [-7.7, 0, 2.3],
    [7.7, 0, -2.3],
    [7.7, 0, 2.3],
  ];
  hearthSpots.forEach(([hx, hy, hz], i) => {
    const fp = new THREE.Group();
    fp.position.set(hx, hy, hz);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.35, 1.7), stoneMat);
    base.position.y = 0.175;
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 2.2, 1.7), stoneMat);
    backWall.position.set(hx < 0 ? -0.55 : 0.55, 1.1, 0);
    const mantel = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 1.9), darkWoodMat);
    mantel.position.set(hx < 0 ? -0.2 : 0.2, 2.25, 0);
    const log1 = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.9, 6), darkWoodMat);
    log1.rotation.x = Math.PI / 2;
    log1.rotation.z = 0.2;
    log1.position.set(0, 0.42, 0);
    fp.add(base, backWall, mantel, log1);
    root.add(fp);

    const flame = createFlameCluster(hx, hy + 0.38, hz, {
      scale: 1.32,
      outerColor: 0xff3600,
      midColor: 0xff8c1a,
      coreColor: 0xfff5b8,
      lightColor: 0xff6a1a,
      lightIntensity: 5.2,
      lightDistance: 14,
      phase: i * 1.57,
    });
    flames.push(flame);
    root.add(flame.group);
  });

  // Burning Rafters / Corner Fires (Mansion engulfed in flames!)
  const cornerFlames: [number, number][] = [
    [-5.8, -5.1],
    [5.8, -5.1],
    [-6.6, 5.1],
    [6.6, 5.1],
    [-2.4, -5.8],
    [2.4, -5.8],
  ];
  cornerFlames.forEach(([cx, cz], i) => {
    const f = createFlameCluster(cx, 0.1, cz, {
      scale: 1.05,
      outerColor: 0xe62e00,
      midColor: 0xff7b00,
      coreColor: 0xffe680,
      withLight: false,
      phase: i * 1.9 + 0.4,
    });
    flames.push(f);
    root.add(f.group);
  });

  // Rising glowing embers + dark smoke wisps
  const embers = createParticleSystem(
    145,
    0xff922b,
    0.17,
    { minX: -11.5, maxX: 11.5, minY: 0.1, maxY: 8.2, minZ: -7.5, maxZ: 7.5 },
    'RISE',
    0.92,
  );
  const sparks = createParticleSystem(
    75,
    0xffe066,
    0.11,
    { minX: -10, maxX: 10, minY: 0.2, maxY: 7.0, minZ: -6.5, maxZ: 6.5 },
    'RISE',
    0.85,
  );
  particles.push(embers, sparks);
  root.add(embers.points, sparks.points);

  return h;
}

// ============================================================================
// 2. OGRE STREET (Rainy Victorian London Alley · 1888)
// ============================================================================
function buildOgreStreet(scene: THREE.Scene): SceneHandles {
  const h = createEmptyHandles();
  const { root, flames, particles, pulsers, drifters, ripples, textures } = h;

  scene.background = new THREE.Color(0x060a12);
  scene.fog = new THREE.FogExp2(0x0b1220, 0.036);

  root.add(new THREE.AmbientLight(0x3a507c, 1.15));
  const moonLight = new THREE.DirectionalLight(0x88b4ff, 1.15);
  moonLight.position.set(-7, 16, -5);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(1024, 1024);
  root.add(moonLight);

  // Wet Victorian Cobblestone Texture with specular sheen
  const cobbleTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, hh) => {
      ctx.fillStyle = '#0f1520';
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
          ctx.strokeStyle = 'rgba(140,185,255,0.11)';
          ctx.strokeRect(c * cw + offset + 3, r * rh + 3, cw - 6, rh - 6);
        }
      }
    },
    5,
    3.5,
  );
  textures.push(cobbleTex);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 24),
    new THREE.MeshStandardMaterial({ map: cobbleTex, roughness: 0.25, metalness: 0.35 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  addDuelZoneFrame(root, 0x60a5fa, 0xf59e0b, pulsers);

  // Reflective Rain Puddles + Expanding Raindrop Ripple Rings
  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x1e3a5f,
    roughness: 0.08,
    metalness: 0.85,
    transparent: true,
    opacity: 0.55,
  });
  const puddleCoords: [number, number, number][] = [
    [-6.6, -4.4, 1.15],
    [6.8, -4.2, 1.05],
    [-6.8, 4.3, 1.2],
    [6.5, 4.5, 1.0],
  ];
  puddleCoords.forEach(([px, pz, rad], i) => {
    const puddle = new THREE.Mesh(new THREE.CircleGeometry(rad, 24), puddleMat);
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.set(px, 0.018, pz);
    root.add(puddle);

    const ripMat = new THREE.MeshBasicMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });
    const rip = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.17, 24), ripMat);
    rip.rotation.x = -Math.PI / 2;
    rip.position.set(px, 0.024, pz);
    root.add(rip);
    ripples.push({ mesh: rip, mat: ripMat, phase: i * 0.28, speed: 0.85 });
  });

  // Victorian Brick Facades with Warm Lit Alley Windows on both flanks
  const brickMat = new THREE.MeshStandardMaterial({ color: 0x261d24, roughness: 0.9 });
  const winGlowMat = new THREE.MeshBasicMaterial({ color: 0xffc46b, transparent: true, opacity: 0.72 });
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x4b3423, roughness: 0.85 });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x3e2718, roughness: 0.82 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x181c24, metalness: 0.88, roughness: 0.28 });

  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(1.6, 4.6, 16), brickMat);
    wall.position.set(side * 9.5, 2.3, 0);
    wall.castShadow = true;
    root.add(wall);

    // Warm paned Victorian windows
    for (const wz of [-4.2, 0, 4.2]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.4, 1.15), ironMat);
      frame.position.set(side * 8.68, 2.6, wz);
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.2), winGlowMat);
      pane.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      pane.position.set(side * 8.6, 2.6, wz);
      root.add(frame, pane);
    }
  }

  // Stacked Crates & Wooden Barrels with Iron Hoops
  const propSpots: [number, number, boolean][] = [
    [-7.9, -3.7, false],
    [-7.4, 3.6, true],
    [7.8, -3.5, true],
    [7.9, 3.4, false],
  ];
  for (const [px, pz, isBarrel] of propSpots) {
    if (isBarrel) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.38, 1.05, 12), barrelMat);
      barrel.position.set(px, 0.525, pz);
      barrel.castShadow = true;
      const hoop1 = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.03, 6, 16), ironMat);
      hoop1.rotation.x = Math.PI / 2;
      hoop1.position.set(px, 0.32, pz);
      const hoop2 = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.03, 6, 16), ironMat);
      hoop2.rotation.x = Math.PI / 2;
      hoop2.position.set(px, 0.78, pz);
      root.add(barrel, hoop1, hoop2);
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

  // 4 Victorian Gas Streetlamps with Volumetric Glow Halos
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
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.38, 6), ironMat);
    cap.position.y = 4.08;
    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.19, 0.5, 6),
      new THREE.MeshBasicMaterial({ color: 0xffd27d, transparent: true, opacity: 0.62 }),
    );
    glass.position.y = 3.7;
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(0.68, 12, 12),
      new THREE.MeshBasicMaterial({
        color: 0xffb84d,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    halo.position.y = 3.68;
    lamp.add(plinth, post, cap, glass, halo);
    root.add(lamp);

    const flame = createFlameCluster(lx, 3.48, lz, {
      scale: 0.56,
      outerColor: 0xffa94d,
      midColor: 0xffd43b,
      coreColor: 0xffffff,
      lightColor: 0xffbb55,
      lightIntensity: 4.8,
      lightDistance: 13,
      phase: i * 1.8,
    });
    flames.push(flame);
    root.add(flame.group);
  });

  // Multi-layered drifting London fog banks
  const fogMat = new THREE.MeshBasicMaterial({
    color: 0x7a94bd,
    transparent: true,
    opacity: 0.085,
    depthWrite: false,
  });
  for (let i = 0; i < 5; i++) {
    const fogPlane = new THREE.Mesh(new THREE.PlaneGeometry(15, 4.8), fogMat);
    fogPlane.rotation.x = -Math.PI / 2;
    const bx = (i - 2) * 3.2;
    fogPlane.position.set(bx, 0.32 + i * 0.12, (i % 2 === 0 ? -1 : 1) * 3.6);
    root.add(fogPlane);
    drifters.push({ obj: fogPlane, baseX: bx, ampX: 2.5, speed: 0.22 + i * 0.05, phase: i * 1.3 });
  }

  // Heavy Animated Falling Rain
  const rain = createParticleSystem(
    240,
    0x93c5fd,
    0.14,
    { minX: -12.5, maxX: 12.5, minY: 0, maxY: 11.5, minZ: -8.5, maxZ: 8.5 },
    'RAIN',
    0.66,
  );
  particles.push(rain);
  root.add(rain.points);

  return h;
}

// ============================================================================
// 3. COLISEO DE ROMA (Pillar Men Ruins & Red Stone of Aja · 1938)
// ============================================================================
function buildColosseumRuins(scene: THREE.Scene): SceneHandles {
  const h = createEmptyHandles();
  const { root, flames, particles, spinners, pulsers, bobbers, textures } = h;

  scene.background = new THREE.Color(0x081011);
  scene.fog = new THREE.FogExp2(0x0c1a1b, 0.025);

  root.add(new THREE.AmbientLight(0x3a544e, 1.25));
  const moonLight = new THREE.DirectionalLight(0xd2ffee, 1.1);
  moonLight.position.set(6, 16, -6);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(1024, 1024);
  root.add(moonLight);

  // Travertine Roman Stone Floor with Concentric Arena Markings
  const stoneTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, hh) => {
      ctx.fillStyle = '#292621';
      ctx.fillRect(0, 0, w, hh);
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 3;
      for (let y = 0; y < hh; y += 64) {
        for (let x = 0; x < w; x += 128) {
          const off = ((y / 64) % 2) * 64;
          ctx.fillStyle = (x + y) % 128 === 0 ? '#36322b' : '#2b2822';
          ctx.fillRect(x + off, y, 126, 62);
          ctx.strokeRect(x + off, y, 126, 62);
        }
      }
    },
    5,
    4,
  );
  textures.push(stoneTex);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 24),
    new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.8, metalness: 0.08 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  addDuelZoneFrame(root, 0x00e599, 0xf2c12e, pulsers);

  // Counter-rotating Pillar Men Emerald Rune Circles
  const runeMat = new THREE.MeshBasicMaterial({
    color: 0x00e599,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
  });
  const outerRune = new THREE.Mesh(new THREE.RingGeometry(3.15, 3.38, 48), runeMat);
  outerRune.rotation.x = -Math.PI / 2;
  outerRune.position.y = 0.026;
  const innerRune = new THREE.Mesh(new THREE.RingGeometry(2.1, 2.22, 6), runeMat);
  innerRune.rotation.x = -Math.PI / 2;
  innerRune.position.y = 0.028;
  root.add(outerRune, innerRune);
  spinners.push(
    { obj: outerRune, speed: 0.14, axis: 'z' },
    { obj: innerRune, speed: -0.22, axis: 'z' },
  );

  // Red Stone of Aja Altar at upper center!
  const colMat = new THREE.MeshStandardMaterial({ color: 0xc4b9a6, roughness: 0.7 });
  const darkMarbleMat = new THREE.MeshStandardMaterial({ color: 0x1f2626, roughness: 0.5, metalness: 0.25 });
  const ajaMat = new THREE.MeshStandardMaterial({
    color: 0xff1e42,
    emissive: 0xff1e42,
    emissiveIntensity: 0.9,
    roughness: 0.12,
    metalness: 0.35,
  });
  pulsers.push({ mat: ajaMat, base: 0.75, amp: 0.45, speed: 2.8, phase: 0 });

  const altar = new THREE.Group();
  altar.position.set(0, 0, -5.6);
  const altarStep = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.35, 1.8), darkMarbleMat);
  altarStep.position.y = 0.175;
  const altarPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 1.35, 8), colMat);
  altarPillar.position.y = 0.85;
  const ajaCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), ajaMat);
  ajaCrystal.position.y = 2.15;
  ajaCrystal.scale.set(0.85, 1.35, 0.85);
  const ajaLight = new THREE.PointLight(0xff2a55, 4.2, 10, 1.8);
  ajaLight.position.set(0, 2.2, 0.2);
  altar.add(altarStep, altarPillar, ajaCrystal, ajaLight);
  root.add(altar);
  bobbers.push({ obj: ajaCrystal, baseY: 2.15, ampY: 0.22, speed: 2.2, phase: 0, spinY: 1.1 });

  // 8 Ancient Roman Columns (varying broken heights) + Fallen Column Drums
  const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x946a36, metalness: 0.82, roughness: 0.32 });
  const cols: [number, number, number][] = [
    [-8.5, -4.8, 4.6],
    [-8.5, -1.6, 3.2],
    [-8.5, 1.6, 4.9],
    [-8.5, 4.8, 2.8],
    [8.5, -4.8, 3.9],
    [8.5, -1.6, 4.8],
    [8.5, 1.6, 3.0],
    [8.5, 4.8, 4.3],
  ];
  for (const [cx, cz, ch] of cols) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.54, ch, 14), colMat);
    col.position.set(cx, ch / 2, cz);
    col.castShadow = true;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.36, 1.3), colMat);
    base.position.set(cx, 0.18, cz);
    root.add(col, base);
    if (ch > 4.2) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.3, 1.32), colMat);
      cap.position.set(cx, ch + 0.15, cz);
      root.add(cap);
    }
  }
  // Fallen broken column drum
  const fallen = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 1.5, 12), colMat);
  fallen.rotation.z = Math.PI / 2;
  fallen.rotation.y = 0.45;
  fallen.position.set(-5.8, 0.44, -5.2);
  root.add(fallen);

  // 4 Bronze Tripod Braziers with Roaring Flames
  const brazierCoords: [number, number][] = [
    [-6.9, -3.5],
    [-6.9, 3.5],
    [6.9, -3.5],
    [6.9, 3.5],
  ];
  brazierCoords.forEach(([bx, bz], i) => {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.34, 0.6, 10), bronzeMat);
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

    const flame = createFlameCluster(bx, 1.2, bz, {
      scale: 1.25,
      outerColor: 0xff5500,
      midColor: 0xffb703,
      coreColor: 0xe6fff5,
      lightColor: 0xff8833,
      lightIntensity: 4.8,
      lightDistance: 13,
      phase: i * 1.5,
    });
    flames.push(flame);
    root.add(flame.group);
  });

  // Floating Emerald & Gold Ancient Motes
  const dust = createParticleSystem(
    115,
    0x5eead4,
    0.15,
    { minX: -11.5, maxX: 11.5, minY: 0.2, maxY: 7.0, minZ: -7.5, maxZ: 7.5 },
    'FLOAT',
    0.78,
  );
  particles.push(dust);
  root.add(dust.points);

  return h;
}

// ============================================================================
// 4. DESIERTO DE EL CAIRO (Egyptian Dunes, Pyramids & Obelisks · 1988)
// ============================================================================
function buildCairoDesert(scene: THREE.Scene): SceneHandles {
  const h = createEmptyHandles();
  const { root, flames, particles, pulsers, textures } = h;

  scene.background = new THREE.Color(0x1b1008);
  scene.fog = new THREE.FogExp2(0x2b190b, 0.024);

  root.add(new THREE.AmbientLight(0x784e28, 1.32));
  const sunLight = new THREE.DirectionalLight(0xffcf70, 1.4);
  sunLight.position.set(-8, 14, -5);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  root.add(sunLight);

  // Rippled Golden Desert Sand Texture
  const sandTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, hh) => {
      ctx.fillStyle = '#5e3d1e';
      ctx.fillRect(0, 0, w, hh);
      for (let y = 0; y < hh; y += 16) {
        ctx.strokeStyle = y % 32 === 0 ? 'rgba(242,193,46,0.18)' : 'rgba(40,20,8,0.24)';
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

  // Sculpted 3D Undulating Sand Floor (raised dunes around perimeter, flat center)
  const floorGeo = new THREE.PlaneGeometry(38, 26, 40, 28);
  const posAttr = floorGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i); // becomes -z after rotation
    const outsideCenter = Math.max(0, Math.abs(x) - 6.8) + Math.max(0, Math.abs(y) - 4.1);
    const dune =
      outsideCenter > 0
        ? Math.min(1.8, outsideCenter * 0.22) * (0.6 + 0.4 * Math.sin(x * 0.55 + y * 0.45))
        : 0;
    posAttr.setZ(i, dune);
  }
  floorGeo.computeVertexNormals();
  const floor = new THREE.Mesh(
    floorGeo,
    new THREE.MeshStandardMaterial({ map: sandTex, roughness: 0.92, metalness: 0.04 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  // Carved Sandstone Temple Duel Slab in center
  const slabMat = new THREE.MeshStandardMaterial({ color: 0x482f1a, roughness: 0.85 });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(12.9, 0.12, 7.7), slabMat);
  slab.position.y = 0.02;
  slab.receiveShadow = true;
  root.add(slab);

  addDuelZoneFrame(root, 0xf2c12e, 0xff922b, pulsers);

  const obeliskMat = new THREE.MeshStandardMaterial({ color: 0x8f663b, roughness: 0.74 });
  const pyramidMat = new THREE.MeshStandardMaterial({ color: 0x7a542d, roughness: 0.85 });
  const glyphMat = new THREE.MeshStandardMaterial({
    color: 0xf2c12e,
    emissive: 0xf2c12e,
    emissiveIntensity: 0.65,
    metalness: 0.65,
  });
  pulsers.push({ mat: glyphMat, base: 0.55, amp: 0.35, speed: 2.0, phase: 0.5 });

  // Twin Egyptian Pyramids framing the upper corners
  const pyr1 = new THREE.Mesh(new THREE.ConeGeometry(2.6, 2.8, 4), pyramidMat);
  pyr1.rotation.y = Math.PI / 4;
  pyr1.position.set(-10.2, 1.4, -7.2);
  const pyr2 = new THREE.Mesh(new THREE.ConeGeometry(2.1, 2.3, 4), pyramidMat);
  pyr2.rotation.y = Math.PI / 4;
  pyr2.position.set(10.0, 1.15, -7.0);
  root.add(pyr1, pyr2);

  // 4 Tall Egyptian Obelisks with Glowing Hieroglyph Bands & Gold Pyramidions
  const obelisks: [number, number][] = [
    [-8.1, -4.2],
    [-8.1, 4.2],
    [8.1, -4.2],
    [8.1, 4.2],
  ];
  for (const [ox, oz] of obelisks) {
    const ob = new THREE.Group();
    ob.position.set(ox, 0, oz);
    const ped = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.45, 1.3), obeliskMat);
    ped.position.y = 0.225;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.6, 4.5, 4), obeliskMat);
    shaft.rotation.y = Math.PI / 4;
    shaft.position.y = 2.45;
    shaft.castShadow = true;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.82, 4), glyphMat);
    tip.rotation.y = Math.PI / 4;
    tip.position.y = 5.1;
    const band1 = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.14, 0.76), glyphMat);
    band1.position.y = 2.1;
    const band2 = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.14, 0.64), glyphMat);
    band2.position.y = 3.2;
    ob.add(ped, shaft, tip, band1, band2);
    root.add(ob);
  }

  // 4 Sandstone Desert Fire Torches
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

    const flame = createFlameCluster(tx, 1.72, tz, {
      scale: 1.05,
      outerColor: 0xff5500,
      midColor: 0xffb703,
      coreColor: 0xfff8d6,
      lightColor: 0xffa23a,
      lightIntensity: 4.4,
      lightDistance: 12,
      phase: i * 1.4,
    });
    flames.push(flame);
    root.add(flame.group);
  });

  // Sweeping Golden Sandstorm Particles
  const sandstorm = createParticleSystem(
    200,
    0xf5cf76,
    0.14,
    { minX: -13, maxX: 13, minY: 0.2, maxY: 6.0, minZ: -8.5, maxZ: 8.5 },
    'SAND',
    0.58,
  );
  particles.push(sandstorm);
  root.add(sandstorm.points);

  return h;
}

// ============================================================================
// 5. MANSIÓN DE DIO (The World Clockwork, Coffin Dais & Violet Flames)
// ============================================================================
function buildDioMansion(scene: THREE.Scene): SceneHandles {
  const h = createEmptyHandles();
  const { root, flames, particles, spinners, pulsers, bobbers, textures } = h;

  scene.background = new THREE.Color(0x0a0514);
  scene.fog = new THREE.FogExp2(0x130820, 0.028);

  root.add(new THREE.AmbientLight(0x4e2d70, 1.28));
  const goldLight = new THREE.DirectionalLight(0xf2c12e, 1.15);
  goldLight.position.set(0, 16, 6);
  goldLight.castShadow = true;
  goldLight.shadow.mapSize.set(1024, 1024);
  root.add(goldLight);

  // Glossy Obsidian & Gold Marble Checkerboard Floor
  const checkerTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, _hh) => {
      const cells = 4;
      const sz = w / cells;
      for (let y = 0; y < cells; y++) {
        for (let x = 0; x < cells; x++) {
          ctx.fillStyle = (x + y) % 2 === 0 ? '#130b1e' : '#231436';
          ctx.fillRect(x * sz, y * sz, sz, sz);
          ctx.strokeStyle = 'rgba(242,193,46,0.24)';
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
    new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.3, metalness: 0.48 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  addDuelZoneFrame(root, 0xf2c12e, 0xa855f7, pulsers);

  // Interlocking 3D Golden "The World" Toothed Clockwork Gears + Stuttering Clock Hand!
  const gearMat = new THREE.MeshBasicMaterial({
    color: 0xf2c12e,
    transparent: true,
    opacity: 0.3,
    side: THREE.DoubleSide,
  });
  const innerGear = createToothedGear(1.75, 2.02, 16, 0.04, gearMat);
  innerGear.position.y = 0.028;
  const outerGear = createToothedGear(2.85, 3.12, 24, 0.04, gearMat);
  outerGear.position.y = 0.025;
  root.add(innerGear, outerGear);
  spinners.push(
    { obj: innerGear, speed: 0.25, axis: 'y', stutter: true },
    { obj: outerGear, speed: -0.15, axis: 'y', stutter: true },
  );

  // Sweeping Clock Hand Pivot (stutters periodically like Za Warudo Time Stop!)
  const clockPivot = new THREE.Group();
  clockPivot.position.y = 0.036;
  const handMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.03, 2.6),
    new THREE.MeshBasicMaterial({ color: 0xf2c12e, transparent: true, opacity: 0.42 }),
  );
  handMesh.position.z = -1.3;
  clockPivot.add(handMesh);
  root.add(clockPivot);
  spinners.push({ obj: clockPivot, speed: -0.45, axis: 'y', stutter: true });

  // DIO's Black-and-Gold Coffin on a Raised Dais at upper center!
  const obsMat = new THREE.MeshStandardMaterial({ color: 0x160e22, metalness: 0.72, roughness: 0.25 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf2c12e, metalness: 0.9, roughness: 0.18 });
  const crimsonMat = new THREE.MeshStandardMaterial({ color: 0x6b0f26, roughness: 0.85 });

  const dais = new THREE.Group();
  dais.position.set(0, 0, -5.6);
  const daisStep = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.36, 2.1), obsMat);
  daisStep.position.y = 0.18;
  const daisTrim = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.08, 2.2), goldMat);
  daisTrim.position.y = 0.38;
  const coffinBody = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.72, 1.05), obsMat);
  coffinBody.position.y = 0.76;
  coffinBody.castShadow = true;
  const coffinLid = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.12, 1.12), goldMat);
  coffinLid.position.y = 1.15;
  const coffinCross = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.16), crimsonMat);
  coffinCross.position.y = 1.24;
  dais.add(daisStep, daisTrim, coffinBody, coffinLid, coffinCross);
  root.add(dais);

  // Floating Golden Time-Stopped Knives hovering around flanks
  const knifeMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, metalness: 0.95, roughness: 0.15 });
  const knifeSpots: [number, number, number][] = [
    [-6.3, 1.8, -0.4],
    [-6.1, 2.2, 0.4],
    [6.3, 1.8, -0.4],
    [6.1, 2.2, 0.4],
  ];
  knifeSpots.forEach(([kx, ky, kz], i) => {
    const knife = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.65, 4), knifeMat);
    knife.position.set(kx, ky, kz);
    knife.rotation.z = kx < 0 ? -Math.PI / 2 : Math.PI / 2;
    root.add(knife);
    bobbers.push({ obj: knife, baseY: ky, ampY: 0.18, speed: 2.0, phase: i * 1.3 });
  });

  // 4 Tall Gothic Candelabras with Animated Violet-Gold Stand Flames
  const candelabras: [number, number][] = [
    [-7.7, -3.5],
    [-7.7, 3.5],
    [7.7, -3.5],
    [7.7, 3.5],
  ];
  candelabras.forEach(([cx, cz], i) => {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 0.4, 8), obsMat);
    base.position.set(cx, 0.2, cz);
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 3.3, 8), obsMat);
    pillar.position.set(cx, 1.8, cz);
    pillar.castShadow = true;
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.28, 0.24, 8), goldMat);
    dish.position.set(cx, 3.5, cz);
    root.add(base, pillar, dish);

    const flame = createFlameCluster(cx, 3.6, cz, {
      scale: 1.15,
      outerColor: 0x9333ea,
      midColor: 0xf2c12e,
      coreColor: 0xffffff,
      lightColor: 0xc084fc,
      lightIntensity: 5.0,
      lightDistance: 14,
      phase: i * 1.6,
    });
    flames.push(flame);
    root.add(flame.group);
  });

  // Floating Golden & Violet Stand Aura Motes
  const goldMotes = createParticleSystem(
    115,
    0xf2c12e,
    0.16,
    { minX: -11.5, maxX: 11.5, minY: 0.2, maxY: 8.0, minZ: -7.5, maxZ: 7.5 },
    'RISE',
    0.84,
  );
  const violetMotes = createParticleSystem(
    75,
    0xc084fc,
    0.14,
    { minX: -11, maxX: 11, minY: 0.2, maxY: 7.0, minZ: -7, maxZ: 7 },
    'FLOAT',
    0.72,
  );
  particles.push(goldMotes, violetMotes);
  root.add(goldMotes.points, violetMotes.points);

  return h;
}

// ============================================================================
// 6. MORIOH-CHO (Bizarre Golden Summer Plaza & Sakura Trees · 1999)
// ============================================================================
function buildMoriohTown(scene: THREE.Scene): SceneHandles {
  const h = createEmptyHandles();
  const { root, flames, particles, pulsers, swayers, textures } = h;

  scene.background = new THREE.Color(0x1e1326);
  scene.fog = new THREE.FogExp2(0x2c1b36, 0.023);

  root.add(new THREE.AmbientLight(0x946b9e, 1.38));
  const goldenSun = new THREE.DirectionalLight(0xffe082, 1.32);
  goldenSun.position.set(6, 16, 5);
  goldenSun.castShadow = true;
  goldenSun.shadow.mapSize.set(1024, 1024);
  root.add(goldenSun);

  // Stylized Morioh-cho Pastel Diamond Plaza Texture
  const plazaTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, hh) => {
      ctx.fillStyle = '#2d2038';
      ctx.fillRect(0, 0, w, hh);
      const step = 64;
      for (let y = 0; y < hh; y += step) {
        for (let x = 0; x < w; x += step) {
          ctx.fillStyle = ((x + y) / step) % 2 === 0 ? '#3a274a' : '#2b1d37';
          ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
          ctx.strokeStyle = 'rgba(244,114,182,0.16)';
          ctx.strokeRect(x + 2, y + 2, step - 4, step - 4);
        }
      }
      // Subtle golden diamond inlay
      ctx.strokeStyle = 'rgba(253,224,71,0.18)';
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
    new THREE.MeshStandardMaterial({ map: plazaTex, roughness: 0.62, metalness: 0.1 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  addDuelZoneFrame(root, 0xf472b6, 0xfde047, pulsers);

  // Iconic Vermilion Japanese Torii Gate Archway at upper center!
  const toriiRedMat = new THREE.MeshStandardMaterial({ color: 0xd92638, roughness: 0.48 });
  const toriiBlackMat = new THREE.MeshStandardMaterial({ color: 0x17141d, roughness: 0.55 });
  const torii = new THREE.Group();
  torii.position.set(0, 0, -5.8);
  for (const tx of [-2.2, 2.2]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 4.2, 10), toriiRedMat);
    col.position.set(tx, 2.1, 0);
    col.castShadow = true;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.45, 10), toriiBlackMat);
    base.position.set(tx, 0.225, 0);
    torii.add(col, base);
  }
  const lowerBeam = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.26, 0.34), toriiRedMat);
  lowerBeam.position.set(0, 3.45, 0);
  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.36, 0.52), toriiRedMat);
  topBeam.position.set(0, 4.25, 0);
  const topCap = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.14, 0.58), toriiBlackMat);
  topCap.position.set(0, 4.48, 0);
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.72, 0.18), toriiBlackMat);
  plaque.position.set(0, 3.85, 0.08);
  torii.add(lowerBeam, topBeam, topCap, plaque);
  root.add(torii);

  // 2 Swaying 3D Cherry Blossom (Sakura) Trees in upper corners
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a2f24, roughness: 0.88 });
  const blossomMat = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.72 });
  const blossomMat2 = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.75 });
  const treeCoords: [number, number][] = [
    [-8.6, -4.8],
    [8.6, -4.8],
  ];
  treeCoords.forEach(([tx, tz], i) => {
    const tree = new THREE.Group();
    tree.position.set(tx, 0, tz);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 3.2, 8), trunkMat);
    trunk.position.y = 1.6;
    trunk.castShadow = true;
    const canopy = new THREE.Group();
    canopy.position.y = 3.2;
    const puff1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.35, 1), blossomMat);
    const puff2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.0, 1), blossomMat2);
    puff2.position.set(0.85, 0.35, 0.35);
    const puff3 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 1), blossomMat);
    puff3.position.set(-0.8, 0.25, -0.25);
    canopy.add(puff1, puff2, puff3);
    tree.add(trunk, canopy);
    root.add(tree);
    swayers.push({ obj: canopy, ampZ: 0.05, speed: 1.3, phase: i * 1.9 });
  });

  // 4 Glowing Stone Lanterns (Tōrō) along flanks
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xdccce3, roughness: 0.58 });
  const pinkGoldMat = new THREE.MeshStandardMaterial({
    color: 0xf472b6,
    emissive: 0xf472b6,
    emissiveIntensity: 0.42,
    metalness: 0.45,
  });
  pulsers.push({ mat: pinkGoldMat, base: 0.38, amp: 0.24, speed: 1.8, phase: 0 });

  const lanterns: [number, number][] = [
    [-7.8, -1.6],
    [-7.8, 3.4],
    [7.8, -1.6],
    [7.8, 3.4],
  ];
  lanterns.forEach(([lx, lz], i) => {
    const g = new THREE.Group();
    g.position.set(lx, 0, lz);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.4, 0.92), stoneMat);
    base.position.y = 0.2;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 2.2, 8), stoneMat);
    post.position.y = 1.4;
    post.castShadow = true;
    const lanternBox = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.68, 0.68), pinkGoldMat);
    lanternBox.position.y = 2.75;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.72, 0.48, 4), stoneMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 3.32;
    const light = new THREE.PointLight(0xffb3d9, 3.5, 11, 1.7);
    light.position.set(0, 2.8, 0);
    g.add(base, post, lanternBox, roof, light);
    root.add(g);

    const flame = createFlameCluster(lx, 2.55, lz, {
      scale: 0.48,
      outerColor: 0xf472b6,
      midColor: 0xfde047,
      coreColor: 0xffffff,
      withLight: false,
      phase: i * 1.3,
    });
    flames.push(flame);
    root.add(flame.group);
  });

  // Floating Sakura Cherry Blossom Petals & Golden Summer Sparkles
  const petals = createParticleSystem(
    140,
    0xf9a8d4,
    0.2,
    { minX: -12.5, maxX: 12.5, minY: 0.2, maxY: 9.5, minZ: -8.5, maxZ: 8.5 },
    'PETAL',
    0.88,
  );
  const sparkles = createParticleSystem(
    80,
    0xfde047,
    0.14,
    { minX: -11.5, maxX: 11.5, minY: 0.2, maxY: 7.0, minZ: -7.5, maxZ: 7.5 },
    'FLOAT',
    0.75,
  );
  particles.push(petals, sparkles);
  root.add(petals.points, sparkles.points);

  return h;
}

function buildArenaScene(arenaId: BoardArenaId, scene: THREE.Scene): SceneHandles {
  switch (arenaId) {
    case 'joestar-mansion':
      return buildJoestarMansion(scene);
    case 'ogre-street':
      return buildOgreStreet(scene);
    case 'colosseum-ruins':
      return buildColosseumRuins(scene);
    case 'cairo-desert':
      return buildCairoDesert(scene);
    case 'dio-mansion':
      return buildDioMansion(scene);
    case 'morioh-town':
      return buildMoriohTown(scene);
  }
}

export function ThreeBoardCanvas({ arenaId }: ThreeBoardCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: false,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    const width = host.clientWidth || window.innerWidth;
    const height = host.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Fixed ~75 degree top-down 3D perspective camera (atan2(15.8, 4.23) = 75.01 deg)
    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    camera.position.set(0, 15.8, 4.23);
    camera.lookAt(0, 0, 0);

    const handles = buildArenaScene(arenaId, scene);
    scene.add(handles.root);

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

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      const elapsed = (now - startTs) / 1000;
      lastTs = now;

      // 1. Animate organic flickering flames & firelights
      for (const f of handles.flames) {
        const t = elapsed * 7.8 + f.phase;
        const flick1 = Math.sin(t) * 0.15 + Math.sin(t * 2.3 + 1.1) * 0.09;
        const flick2 = Math.cos(t * 1.7 + 0.4) * 0.12;
        f.outer.scale.set(1 + flick2 * 0.65, 1 + flick1 * 1.4, 1 - flick2 * 0.65);
        f.outer.rotation.z = Math.sin(t * 0.95) * 0.15;
        f.mid.scale.set(1 - flick2 * 0.5, 1 + flick1 * 1.15, 1 + flick2 * 0.5);
        f.mid.rotation.z = -Math.sin(t * 1.2) * 0.12;
        f.core.scale.set(1, 1 + flick1 * 0.9, 1);
        if (f.light) {
          f.light.intensity = f.baseLightIntensity * (0.85 + flick1 * 0.98);
        }
      }

      // 2. Animate particle systems (embers, rain, sandstorm, petals, dust)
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
            x += Math.sin(elapsed * 2.1 + i) * 0.24 * dt;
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

      // 3. Spinners (clockwork gears with periodic Time-Stop pause, runes)
      const timeStopPaused = elapsed % 9 > 7.4;
      for (const sp of handles.spinners) {
        if (sp.stutter && timeStopPaused) continue;
        const axis = sp.axis ?? 'z';
        sp.obj.rotation[axis] += sp.speed * dt;
      }

      // 4. Pulsing emissive materials
      for (const p of handles.pulsers) {
        if ('emissiveIntensity' in p.mat) {
          p.mat.emissiveIntensity = p.base + Math.sin(elapsed * p.speed + p.phase) * p.amp;
        }
      }

      // 5. Drifting fog banks
      for (const d of handles.drifters) {
        d.obj.position.x = d.baseX + Math.sin(elapsed * d.speed + d.phase) * d.ampX;
      }

      // 6. Expanding raindrop puddle ripples (Ogre Street)
      for (const r of handles.ripples) {
        const cycle = (elapsed * r.speed + r.phase) % 1;
        const s = 0.6 + cycle * 4.8;
        r.mesh.scale.set(s, s, 1);
        r.mat.opacity = (1 - cycle) * 0.45;
      }

      // 7. Hovering / Bobbing objects (Red Stone of Aja, floating knives)
      for (const b of handles.bobbers) {
        b.obj.position.y = b.baseY + Math.sin(elapsed * b.speed + b.phase) * b.ampY;
        if (b.spinY) b.obj.rotation.y += b.spinY * dt;
      }

      // 8. Swaying sakura canopies (Morioh-cho)
      for (const sw of handles.swayers) {
        sw.obj.rotation.z = Math.sin(elapsed * sw.speed + sw.phase) * sw.ampZ;
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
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
