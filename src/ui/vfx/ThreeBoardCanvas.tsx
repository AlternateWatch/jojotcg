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
  baseScale: number;
}

interface ParticleSystemHandle {
  points: THREE.Points;
  velocities: Float32Array;
  bounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
  mode: 'RISE' | 'RAIN' | 'SAND' | 'PETAL' | 'FLOAT';
}

interface SceneHandles {
  root: THREE.Group;
  flames: AnimatedFlame[];
  particles: ParticleSystemHandle[];
  spinners: { obj: THREE.Object3D; speedY: number }[];
  pulsers: { mat: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial; base: number; amp: number; speed: number; phase: number }[];
  drifters: { obj: THREE.Object3D; baseX: number; ampX: number; speed: number; phase: number }[];
  textures: THREE.Texture[];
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

  const outerGeo = new THREE.ConeGeometry(0.36 * scale, 1.05 * scale, 7);
  outerGeo.translate(0, 0.52 * scale, 0);
  const outerMat = new THREE.MeshBasicMaterial({
    color: options.outerColor ?? 0xff4500,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const outer = new THREE.Mesh(outerGeo, outerMat);

  const midGeo = new THREE.ConeGeometry(0.24 * scale, 0.82 * scale, 6);
  midGeo.translate(0, 0.41 * scale, 0);
  const midMat = new THREE.MeshBasicMaterial({
    color: options.midColor ?? 0xff9d00,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const mid = new THREE.Mesh(midGeo, midMat);

  const coreGeo = new THREE.ConeGeometry(0.13 * scale, 0.52 * scale, 5);
  coreGeo.translate(0, 0.26 * scale, 0);
  const coreMat = new THREE.MeshBasicMaterial({
    color: options.coreColor ?? 0xfff4b8,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);

  group.add(outer, mid, core);

  let light: THREE.PointLight | undefined;
  const baseLightIntensity = options.lightIntensity ?? 4.2;
  if (options.withLight !== false) {
    light = new THREE.PointLight(
      options.lightColor ?? 0xff7b29,
      baseLightIntensity,
      options.lightDistance ?? 11,
      1.7,
    );
    light.position.set(0, 0.7 * scale, 0);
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
    baseScale: scale,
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
      velocities[i * 3] = (Math.random() - 0.5) * 0.45;
      velocities[i * 3 + 1] = 0.8 + Math.random() * 1.4;
      velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.45;
    } else if (mode === 'RAIN') {
      velocities[i * 3] = -1.6;
      velocities[i * 3 + 1] = -(10 + Math.random() * 6);
      velocities[i * 3 + 2] = 0.8;
    } else if (mode === 'SAND') {
      velocities[i * 3] = 2.6 + Math.random() * 2.2;
      velocities[i * 3 + 1] = (Math.random() - 0.5) * 0.25;
      velocities[i * 3 + 2] = 0.6 + Math.random() * 0.7;
    } else if (mode === 'PETAL') {
      velocities[i * 3] = 0.5 + Math.random() * 0.7;
      velocities[i * 3 + 1] = -(0.35 + Math.random() * 0.45);
      velocities[i * 3 + 2] = 0.25 + Math.random() * 0.45;
    } else {
      velocities[i * 3] = (Math.random() - 0.5) * 0.28;
      velocities[i * 3 + 1] = 0.18 + Math.random() * 0.35;
      velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.28;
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
  // Subtle recessed tabletop frame so cards sit inside a clear 3D stage
  const frameMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.35,
    metalness: 0.7,
    roughness: 0.3,
  });
  pulsers.push({ mat: frameMat, base: 0.32, amp: 0.14, speed: 1.6, phase: 0 });

  const w = 12.6;
  const d = 7.4;
  const barThickness = 0.08;
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, barThickness), frameMat);
  topBar.position.set(0, 0.04, -d / 2);
  const botBar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, barThickness), frameMat);
  botBar.position.set(0, 0.04, d / 2);
  const leftBar = new THREE.Mesh(new THREE.BoxGeometry(barThickness, 0.06, d), frameMat);
  leftBar.position.set(-w / 2, 0.04, 0);
  const rightBar = new THREE.Mesh(new THREE.BoxGeometry(barThickness, 0.06, d), frameMat);
  rightBar.position.set(w / 2, 0.04, 0);

  // Center VS divider line
  const dividerMat = new THREE.MeshBasicMaterial({
    color: secondaryHex,
    transparent: true,
    opacity: 0.32,
  });
  const divider = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.4, 0.05), dividerMat);
  divider.rotation.x = -Math.PI / 2;
  divider.position.set(0, 0.03, 0);

  // Center medallion ring
  const ringMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.25,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.28, 48), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.032, 0);

  root.add(topBar, botBar, leftBar, rightBar, divider, ring);
}

function buildJoestarMansion(scene: THREE.Scene): SceneHandles {
  const root = new THREE.Group();
  const flames: AnimatedFlame[] = [];
  const particles: ParticleSystemHandle[] = [];
  const spinners: SceneHandles['spinners'] = [];
  const pulsers: SceneHandles['pulsers'] = [];
  const drifters: SceneHandles['drifters'] = [];
  const textures: THREE.Texture[] = [];

  scene.background = new THREE.Color(0x130807);
  scene.fog = new THREE.FogExp2(0x1b0a08, 0.028);

  // Warm ambient + fire bounce lighting
  root.add(new THREE.AmbientLight(0x4b2419, 1.3));
  const dirLight = new THREE.DirectionalLight(0xffb478, 1.1);
  dirLight.position.set(4, 14, 6);
  root.add(dirLight);

  // Victorian mahogany wood floor texture
  const woodTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#24120c';
      ctx.fillRect(0, 0, w, h);
      const planks = 8;
      const ph = h / planks;
      for (let i = 0; i < planks; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#2b160e' : '#21100a';
        ctx.fillRect(0, i * ph, w, ph - 2);
        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
        ctx.lineWidth = 2;
        ctx.strokeRect(0, i * ph, w, ph);
        // Subtle wood grain
        ctx.strokeStyle = 'rgba(255,180,120,0.05)';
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
    new THREE.PlaneGeometry(34, 22),
    new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.72, metalness: 0.12 }),
  );
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);

  // Ornate Crimson & Gold Victorian Carpet Runner
  const carpetTex = makeCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#5c101b';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d4a238';
    ctx.lineWidth = 18;
    ctx.strokeRect(20, 20, w - 40, h - 40);
    ctx.strokeStyle = '#f2c12e';
    ctx.lineWidth = 4;
    ctx.strokeRect(42, 42, w - 84, h - 84);
    // Diamond damask pattern
    ctx.strokeStyle = 'rgba(242,193,46,0.18)';
    ctx.lineWidth = 3;
    for (let y = 70; y < h - 70; y += 64) {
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
  });
  textures.push(carpetTex);
  const carpet = new THREE.Mesh(
    new THREE.PlaneGeometry(11.6, 6.8),
    new THREE.MeshStandardMaterial({ map: carpetTex, roughness: 0.9, metalness: 0.05 }),
  );
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.y = 0.015;
  root.add(carpet);

  addDuelZoneFrame(root, 0xf2c12e, 0xff7b29, pulsers);

  // 6 Fluted Victorian Marble Pillars on the flanks
  const marbleMat = new THREE.MeshStandardMaterial({ color: 0xd8cbb8, roughness: 0.45, metalness: 0.1 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd9a63a, roughness: 0.3, metalness: 0.8 });
  const pillarCoords: [number, number][] = [
    [-8.2, -4.6],
    [-8.2, 0],
    [-8.2, 4.6],
    [8.2, -4.6],
    [8.2, 0],
    [8.2, 4.6],
  ];
  for (const [px, pz] of pillarCoords) {
    const pGroup = new THREE.Group();
    pGroup.position.set(px, 0, pz);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.4, 1.1), marbleMat);
    base.position.y = 0.2;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 4.2, 12), marbleMat);
    shaft.position.y = 2.3;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.32, 1.15), goldMat);
    cap.position.y = 4.45;
    pGroup.add(base, shaft, cap);
    root.add(pGroup);
  }

  // Grand Stone Fireplaces on Left & Right with roaring animated fire
  const hearthMat = new THREE.MeshStandardMaterial({ color: 0x3b2c27, roughness: 0.85 });
  const hearthSpots: [number, number, number][] = [
    [-7.6, 0, -2.3],
    [-7.6, 0, 2.3],
    [7.6, 0, -2.3],
    [7.6, 0, 2.3],
  ];
  hearthSpots.forEach(([hx, hy, hz], i) => {
    const hearth = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.78, 0.35, 8), hearthMat);
    hearth.position.set(hx, 0.175, hz);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.07, 8, 16), goldMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(hx, 0.36, hz);
    root.add(hearth, ring);

    const flame = createFlameCluster(hx, hy + 0.32, hz, {
      scale: 1.25,
      outerColor: 0xff3b00,
      midColor: 0xff8c1a,
      coreColor: 0xfff3b0,
      lightColor: 0xff6a1a,
      lightIntensity: 4.8,
      lightDistance: 13,
      phase: i * 1.57,
    });
    flames.push(flame);
    root.add(flame.group);
  });

  // Iconic Joestar Goddess / Stone Mask Pedestal at upper-left flank
  const pedGroup = new THREE.Group();
  pedGroup.position.set(-5.8, 0, -5.2);
  const pedBase = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 1.4), marbleMat);
  pedBase.position.y = 0.55;
  const statue = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 1), goldMat);
  statue.position.y = 1.65;
  pedGroup.add(pedBase, statue);
  root.add(pedGroup);
  spinners.push({ obj: statue, speedY: 0.45 });

  // Extra corner burning flames (mansion in flames!)
  const cornerFlames: [number, number][] = [
    [-5.2, -5.2],
    [5.2, -5.2],
    [-6.6, 5.1],
    [6.6, 5.1],
  ];
  cornerFlames.forEach(([cx, cz], i) => {
    const f = createFlameCluster(cx, 0.05, cz, {
      scale: 0.95,
      outerColor: 0xe62e00,
      midColor: 0xff7b00,
      coreColor: 0xffe680,
      withLight: false,
      phase: i * 2.1 + 0.7,
    });
    flames.push(f);
    root.add(f.group);
  });

  // Rising glowing embers across the burning mansion
  const embers = createParticleSystem(
    120,
    0xff922b,
    0.16,
    { minX: -11, maxX: 11, minY: 0.1, maxY: 7.5, minZ: -7.5, maxZ: 7.5 },
    'RISE',
    0.9,
  );
  particles.push(embers);
  root.add(embers.points);

  return { root, flames, particles, spinners, pulsers, drifters, textures };
}

function buildOgreStreet(scene: THREE.Scene): SceneHandles {
  const root = new THREE.Group();
  const flames: AnimatedFlame[] = [];
  const particles: ParticleSystemHandle[] = [];
  const spinners: SceneHandles['spinners'] = [];
  const pulsers: SceneHandles['pulsers'] = [];
  const drifters: SceneHandles['drifters'] = [];
  const textures: THREE.Texture[] = [];

  scene.background = new THREE.Color(0x070b14);
  scene.fog = new THREE.FogExp2(0x0c1322, 0.038);

  root.add(new THREE.AmbientLight(0x3a4f7a, 1.15));
  const moonLight = new THREE.DirectionalLight(0x88b4ff, 1.05);
  moonLight.position.set(-6, 15, -4);
  root.add(moonLight);

  // Wet Victorian Cobblestone Texture
  const cobbleTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#121824';
      ctx.fillRect(0, 0, w, h);
      const rows = 10;
      const cols = 8;
      const rh = h / rows;
      const cw = w / cols;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (cw / 2);
        for (let c = -1; c <= cols; c++) {
          const shade = 26 + ((r * 13 + c * 7) % 18);
          ctx.fillStyle = `rgb(${shade}, ${shade + 6}, ${shade + 16})`;
          ctx.fillRect(c * cw + offset + 3, r * rh + 3, cw - 6, rh - 6);
          ctx.strokeStyle = 'rgba(130,170,255,0.08)';
          ctx.strokeRect(c * cw + offset + 3, r * rh + 3, cw - 6, rh - 6);
        }
      }
    },
    5,
    3.5,
  );
  textures.push(cobbleTex);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 22),
    new THREE.MeshStandardMaterial({ map: cobbleTex, roughness: 0.35, metalness: 0.25 }),
  );
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);

  addDuelZoneFrame(root, 0x60a5fa, 0xf59e0b, pulsers);

  // Brick Alley Walls & Crates on flanks
  const brickMat = new THREE.MeshStandardMaterial({ color: 0x261d24, roughness: 0.9 });
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x4b3423, roughness: 0.85 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x1a1e26, metalness: 0.85, roughness: 0.3 });

  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(1.4, 3.6, 15), brickMat);
  leftWall.position.set(-9.4, 1.8, 0);
  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(1.4, 3.6, 15), brickMat);
  rightWall.position.set(9.4, 1.8, 0);
  root.add(leftWall, rightWall);

  // Crates & Barrels
  const cratePositions: [number, number, number][] = [
    [-7.8, 0.45, -3.8],
    [-7.4, 0.35, 3.6],
    [7.7, 0.45, -3.5],
    [7.9, 0.35, 3.4],
  ];
  for (const [cx, cy, cz] of cratePositions) {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.9, 0.95), crateMat);
    crate.position.set(cx, cy, cz);
    crate.rotation.y = 0.25;
    root.add(crate);
  }

  // 4 Victorian Gas Streetlamps with flickering warm flames
  const lampCoords: [number, number][] = [
    [-7.8, -1.8],
    [-7.8, 2.2],
    [7.8, -1.8],
    [7.8, 2.2],
  ];
  lampCoords.forEach(([lx, lz], i) => {
    const lamp = new THREE.Group();
    lamp.position.set(lx, 0, lz);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 3.6, 8), ironMat);
    post.position.y = 1.8;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.35, 6), ironMat);
    cap.position.y = 3.85;
    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.18, 0.46, 6),
      new THREE.MeshBasicMaterial({ color: 0xffd27d, transparent: true, opacity: 0.55 }),
    );
    glass.position.y = 3.5;
    lamp.add(post, cap, glass);
    root.add(lamp);

    const flame = createFlameCluster(lx, 3.3, lz, {
      scale: 0.55,
      outerColor: 0xffa94d,
      midColor: 0xffd43b,
      coreColor: 0xffffff,
      lightColor: 0xffbb55,
      lightIntensity: 4.5,
      lightDistance: 12,
      phase: i * 1.8,
    });
    flames.push(flame);
    root.add(flame.group);
  });

  // Drifting translucent London fog wisps
  const fogMat = new THREE.MeshBasicMaterial({
    color: 0x6b82a8,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
  });
  for (let i = 0; i < 4; i++) {
    const fogPlane = new THREE.Mesh(new THREE.PlaneGeometry(14, 4.5), fogMat);
    fogPlane.rotation.x = -Math.PI / 2;
    const bx = (i - 1.5) * 3.5;
    fogPlane.position.set(bx, 0.35 + i * 0.12, (i % 2 === 0 ? -1 : 1) * 3.4);
    root.add(fogPlane);
    drifters.push({ obj: fogPlane, baseX: bx, ampX: 2.2, speed: 0.25 + i * 0.06, phase: i * 1.4 });
  }

  // Animated falling rain streaks
  const rain = createParticleSystem(
    180,
    0x93c5fd,
    0.13,
    { minX: -12, maxX: 12, minY: 0, maxY: 11, minZ: -8, maxZ: 8 },
    'RAIN',
    0.6,
  );
  particles.push(rain);
  root.add(rain.points);

  return { root, flames, particles, spinners, pulsers, drifters, textures };
}

function buildColosseumRuins(scene: THREE.Scene): SceneHandles {
  const root = new THREE.Group();
  const flames: AnimatedFlame[] = [];
  const particles: ParticleSystemHandle[] = [];
  const spinners: SceneHandles['spinners'] = [];
  const pulsers: SceneHandles['pulsers'] = [];
  const drifters: SceneHandles['drifters'] = [];
  const textures: THREE.Texture[] = [];

  scene.background = new THREE.Color(0x091112);
  scene.fog = new THREE.FogExp2(0x0d1b1c, 0.028);

  root.add(new THREE.AmbientLight(0x3a524c, 1.25));
  const moonLight = new THREE.DirectionalLight(0xc8ffe8, 1.0);
  moonLight.position.set(5, 15, -5);
  root.add(moonLight);

  // Ancient Travertine Roman Stone Texture
  const stoneTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#2a2824';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 3;
      for (let y = 0; y < h; y += 64) {
        for (let x = 0; x < w; x += 128) {
          const off = ((y / 64) % 2) * 64;
          ctx.fillStyle = (x + y) % 128 === 0 ? '#33302a' : '#292621';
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
    new THREE.PlaneGeometry(34, 22),
    new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.82, metalness: 0.08 }),
  );
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);

  addDuelZoneFrame(root, 0x00e599, 0xf2c12e, pulsers);

  // Glowing Pillar Men Rune Ring beneath the arena
  const runeMat = new THREE.MeshBasicMaterial({
    color: 0x00e599,
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide,
  });
  const outerRune = new THREE.Mesh(new THREE.RingGeometry(3.2, 3.42, 48), runeMat);
  outerRune.rotation.x = -Math.PI / 2;
  outerRune.position.y = 0.025;
  root.add(outerRune);
  spinners.push({ obj: outerRune, speedY: 0.14 });

  // 8 Ancient Roman Columns (varying broken heights)
  const colMat = new THREE.MeshStandardMaterial({ color: 0xbcb3a2, roughness: 0.72 });
  const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x8a6434, metalness: 0.8, roughness: 0.35 });
  const cols: [number, number, number][] = [
    [-8.4, -4.8, 4.4],
    [-8.4, -1.6, 3.1],
    [-8.4, 1.6, 4.8],
    [-8.4, 4.8, 2.7],
    [8.4, -4.8, 3.8],
    [8.4, -1.6, 4.7],
    [8.4, 1.6, 2.9],
    [8.4, 4.8, 4.2],
  ];
  for (const [cx, cz, ch] of cols) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.52, ch, 12), colMat);
    col.position.set(cx, ch / 2, cz);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.35, 1.25), colMat);
    base.position.set(cx, 0.175, cz);
    root.add(col, base);
  }

  // 4 Bronze Roman Braziers with roaring flames
  const brazierCoords: [number, number][] = [
    [-6.9, -3.5],
    [-6.9, 3.5],
    [6.9, -3.5],
    [6.9, 3.5],
  ];
  brazierCoords.forEach(([bx, bz], i) => {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.35, 0.75, 8), bronzeMat);
    bowl.position.set(bx, 0.45, bz);
    root.add(bowl);

    const flame = createFlameCluster(bx, 0.8, bz, {
      scale: 1.2,
      outerColor: 0xff5500,
      midColor: 0xffaa00,
      coreColor: 0xe6fff5,
      lightColor: 0xff8833,
      lightIntensity: 4.4,
      lightDistance: 12,
      phase: i * 1.5,
    });
    flames.push(flame);
    root.add(flame.group);
  });

  // Floating emerald/gold ancient dust motes
  const dust = createParticleSystem(
    95,
    0x5eead4,
    0.14,
    { minX: -11, maxX: 11, minY: 0.2, maxY: 6.5, minZ: -7.5, maxZ: 7.5 },
    'FLOAT',
    0.75,
  );
  particles.push(dust);
  root.add(dust.points);

  return { root, flames, particles, spinners, pulsers, drifters, textures };
}

function buildCairoDesert(scene: THREE.Scene): SceneHandles {
  const root = new THREE.Group();
  const flames: AnimatedFlame[] = [];
  const particles: ParticleSystemHandle[] = [];
  const spinners: SceneHandles['spinners'] = [];
  const pulsers: SceneHandles['pulsers'] = [];
  const drifters: SceneHandles['drifters'] = [];
  const textures: THREE.Texture[] = [];

  scene.background = new THREE.Color(0x1b1109);
  scene.fog = new THREE.FogExp2(0x28180a, 0.026);

  root.add(new THREE.AmbientLight(0x704926, 1.3));
  const sunLight = new THREE.DirectionalLight(0xffcf70, 1.35);
  sunLight.position.set(-8, 13, -5);
  root.add(sunLight);

  // Rippled Desert Sand Texture
  const sandTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#5c3c1e';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) {
        ctx.strokeStyle = y % 32 === 0 ? 'rgba(242,193,46,0.16)' : 'rgba(40,20,8,0.22)';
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

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 24),
    new THREE.MeshStandardMaterial({ map: sandTex, roughness: 0.92, metalness: 0.04 }),
  );
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);

  // Sandstone Temple Duel Slab in center
  const slabMat = new THREE.MeshStandardMaterial({ color: 0x452d19, roughness: 0.85 });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.08, 7.6), slabMat);
  slab.position.y = 0.01;
  root.add(slab);

  addDuelZoneFrame(root, 0xf2c12e, 0xff922b, pulsers);

  // 4 Egyptian Obelisks with glowing golden hieroglyph bands
  const obeliskMat = new THREE.MeshStandardMaterial({ color: 0x8b6238, roughness: 0.75 });
  const glyphMat = new THREE.MeshStandardMaterial({
    color: 0xf2c12e,
    emissive: 0xf2c12e,
    emissiveIntensity: 0.6,
    metalness: 0.6,
  });
  pulsers.push({ mat: glyphMat, base: 0.5, amp: 0.35, speed: 2.0, phase: 0.5 });

  const obelisks: [number, number][] = [
    [-8.0, -4.2],
    [-8.0, 4.2],
    [8.0, -4.2],
    [8.0, 4.2],
  ];
  for (const [ox, oz] of obelisks) {
    const ob = new THREE.Group();
    ob.position.set(ox, 0, oz);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.58, 4.2, 4), obeliskMat);
    shaft.rotation.y = Math.PI / 4;
    shaft.position.y = 2.1;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.75, 4), glyphMat);
    tip.rotation.y = Math.PI / 4;
    tip.position.y = 4.55;
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.14, 0.75), glyphMat);
    band.position.y = 2.4;
    ob.add(shaft, tip, band);
    root.add(ob);
  }

  // 4 Desert Torches with animated fire
  const torchCoords: [number, number][] = [
    [-7.1, -1.6],
    [-7.1, 1.6],
    [7.1, -1.6],
    [7.1, 1.6],
  ];
  torchCoords.forEach(([tx, tz], i) => {
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 1.7, 6), obeliskMat);
    stand.position.set(tx, 0.85, tz);
    root.add(stand);

    const flame = createFlameCluster(tx, 1.65, tz, {
      scale: 0.95,
      outerColor: 0xff5500,
      midColor: 0xffb703,
      coreColor: 0xfff8d6,
      lightColor: 0xffa23a,
      lightIntensity: 4.0,
      lightDistance: 11,
      phase: i * 1.4,
    });
    flames.push(flame);
    root.add(flame.group);
  });

  // Wind-blown golden sandstorm particles
  const sandstorm = createParticleSystem(
    160,
    0xf5cf76,
    0.13,
    { minX: -12, maxX: 12, minY: 0.2, maxY: 5.5, minZ: -8, maxZ: 8 },
    'SAND',
    0.55,
  );
  particles.push(sandstorm);
  root.add(sandstorm.points);

  return { root, flames, particles, spinners, pulsers, drifters, textures };
}

function buildDioMansion(scene: THREE.Scene): SceneHandles {
  const root = new THREE.Group();
  const flames: AnimatedFlame[] = [];
  const particles: ParticleSystemHandle[] = [];
  const spinners: SceneHandles['spinners'] = [];
  const pulsers: SceneHandles['pulsers'] = [];
  const drifters: SceneHandles['drifters'] = [];
  const textures: THREE.Texture[] = [];

  scene.background = new THREE.Color(0x0b0614);
  scene.fog = new THREE.FogExp2(0x130820, 0.03);

  root.add(new THREE.AmbientLight(0x4b2c6b, 1.25));
  const goldLight = new THREE.DirectionalLight(0xf2c12e, 1.0);
  goldLight.position.set(0, 15, 5);
  root.add(goldLight);

  // Obsidian & Gold Marble Checkerboard Floor
  const checkerTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, _h) => {
      const cells = 4;
      const sz = w / cells;
      for (let y = 0; y < cells; y++) {
        for (let x = 0; x < cells; x++) {
          ctx.fillStyle = (x + y) % 2 === 0 ? '#140c1f' : '#221433';
          ctx.fillRect(x * sz, y * sz, sz, sz);
          ctx.strokeStyle = 'rgba(242,193,46,0.22)';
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
    new THREE.PlaneGeometry(34, 22),
    new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.35, metalness: 0.45 }),
  );
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);

  addDuelZoneFrame(root, 0xf2c12e, 0xa855f7, pulsers);

  // Counter-rotating golden "The World" clockwork rings in the center
  const gearMat = new THREE.MeshBasicMaterial({
    color: 0xf2c12e,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
  });
  const innerGear = new THREE.Mesh(new THREE.RingGeometry(1.9, 2.08, 24), gearMat);
  innerGear.rotation.x = -Math.PI / 2;
  innerGear.position.y = 0.025;
  const outerGear = new THREE.Mesh(new THREE.RingGeometry(3.0, 3.16, 12), gearMat);
  outerGear.rotation.x = -Math.PI / 2;
  outerGear.position.y = 0.024;
  root.add(innerGear, outerGear);
  spinners.push({ obj: innerGear, speedY: 0.22 }, { obj: outerGear, speedY: -0.14 });

  // Gothic Obsidian Pillars & Violet-Gold Candelabras
  const obsMat = new THREE.MeshStandardMaterial({ color: 0x181024, metalness: 0.7, roughness: 0.28 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf2c12e, metalness: 0.9, roughness: 0.2 });

  const candelabras: [number, number][] = [
    [-7.6, -3.4],
    [-7.6, 3.4],
    [7.6, -3.4],
    [7.6, 3.4],
  ];
  candelabras.forEach(([cx, cz], i) => {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 3.2, 8), obsMat);
    pillar.position.set(cx, 1.6, cz);
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.25, 0.22, 8), goldMat);
    dish.position.set(cx, 3.25, cz);
    root.add(pillar, dish);

    const flame = createFlameCluster(cx, 3.35, cz, {
      scale: 1.05,
      outerColor: 0x9333ea,
      midColor: 0xf2c12e,
      coreColor: 0xffffff,
      lightColor: 0xc084fc,
      lightIntensity: 4.8,
      lightDistance: 13,
      phase: i * 1.6,
    });
    flames.push(flame);
    root.add(flame.group);
  });

  // Floating Golden-Violet Stand Aura Motes
  const motes = createParticleSystem(
    110,
    0xf2c12e,
    0.15,
    { minX: -11, maxX: 11, minY: 0.2, maxY: 7.5, minZ: -7.5, maxZ: 7.5 },
    'RISE',
    0.8,
  );
  particles.push(motes);
  root.add(motes.points);

  return { root, flames, particles, spinners, pulsers, drifters, textures };
}

function buildMoriohTown(scene: THREE.Scene): SceneHandles {
  const root = new THREE.Group();
  const flames: AnimatedFlame[] = [];
  const particles: ParticleSystemHandle[] = [];
  const spinners: SceneHandles['spinners'] = [];
  const pulsers: SceneHandles['pulsers'] = [];
  const drifters: SceneHandles['drifters'] = [];
  const textures: THREE.Texture[] = [];

  scene.background = new THREE.Color(0x1c1224);
  scene.fog = new THREE.FogExp2(0x281932, 0.025);

  root.add(new THREE.AmbientLight(0x8a6494, 1.35));
  const goldenSun = new THREE.DirectionalLight(0xffe082, 1.25);
  goldenSun.position.set(6, 15, 5);
  root.add(goldenSun);

  // Bizarre Morioh-cho Pastel Stone Plaza Texture
  const plazaTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#2d2038';
      ctx.fillRect(0, 0, w, h);
      const step = 64;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          ctx.fillStyle = ((x + y) / step) % 2 === 0 ? '#362545' : '#2a1d36';
          ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
          ctx.strokeStyle = 'rgba(244,114,182,0.14)';
          ctx.strokeRect(x + 2, y + 2, step - 4, step - 4);
        }
      }
    },
    5,
    3.5,
  );
  textures.push(plazaTex);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 22),
    new THREE.MeshStandardMaterial({ map: plazaTex, roughness: 0.65, metalness: 0.1 }),
  );
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);

  addDuelZoneFrame(root, 0xf472b6, 0xf2c12e, pulsers);

  // Stylized Morioh Plaza Lantern Pillars (Tōrō-inspired)
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd9c8e0, roughness: 0.6 });
  const pinkGoldMat = new THREE.MeshStandardMaterial({
    color: 0xf472b6,
    emissive: 0xf472b6,
    emissiveIntensity: 0.4,
    metalness: 0.5,
  });
  pulsers.push({ mat: pinkGoldMat, base: 0.35, amp: 0.25, speed: 1.8, phase: 0 });

  const lanterns: [number, number][] = [
    [-7.8, -3.4],
    [-7.8, 3.4],
    [7.8, -3.4],
    [7.8, 3.4],
  ];
  lanterns.forEach(([lx, lz], i) => {
    const g = new THREE.Group();
    g.position.set(lx, 0, lz);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.4, 0.9), stoneMat);
    base.position.y = 0.2;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 2.2, 8), stoneMat);
    post.position.y = 1.4;
    const lanternBox = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.65, 0.65), pinkGoldMat);
    lanternBox.position.y = 2.75;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.68, 0.45, 4), stoneMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 3.28;
    const light = new THREE.PointLight(0xffb3d9, 3.2, 10, 1.8);
    light.position.set(0, 2.8, 0);
    g.add(base, post, lanternBox, roof, light);
    root.add(g);

    const flame = createFlameCluster(lx, 2.55, lz, {
      scale: 0.45,
      outerColor: 0xf472b6,
      midColor: 0xfde047,
      coreColor: 0xffffff,
      withLight: false,
      phase: i * 1.3,
    });
    flames.push(flame);
    root.add(flame.group);
  });

  // Floating Cherry Blossom Petals & Golden Summer Sparkles
  const petals = createParticleSystem(
    110,
    0xf9a8d4,
    0.18,
    { minX: -12, maxX: 12, minY: 0.2, maxY: 9, minZ: -8, maxZ: 8 },
    'PETAL',
    0.85,
  );
  const sparkles = createParticleSystem(
    65,
    0xfde047,
    0.13,
    { minX: -11, maxX: 11, minY: 0.2, maxY: 6.5, minZ: -7.5, maxZ: 7.5 },
    'FLOAT',
    0.7,
  );
  particles.push(petals, sparkles);
  root.add(petals.points, sparkles.points);

  return { root, flames, particles, spinners, pulsers, drifters, textures };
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
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // ~75 degree top-down 3D perspective camera (atan2(15.8, 4.23) = 75.01 deg)
    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    const BASE_CAM_Y = 15.8;
    const BASE_CAM_Z = 4.23;
    camera.position.set(0, BASE_CAM_Y, BASE_CAM_Z);
    camera.lookAt(0, 0, 0);

    const handles = buildArenaScene(arenaId, scene);
    scene.add(handles.root);

    // Subtle mouse parallax for tactile 3D depth
    const targetMouse = { x: 0, y: 0 };
    const smoothMouse = { x: 0, y: 0 };
    const onPointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      targetMouse.x = nx;
      targetMouse.y = ny;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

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

      // Smooth 75-deg camera sway + subtle mouse parallax
      smoothMouse.x += (targetMouse.x - smoothMouse.x) * 0.04;
      smoothMouse.y += (targetMouse.y - smoothMouse.y) * 0.04;
      camera.position.x = smoothMouse.x * 0.5 + Math.sin(elapsed * 0.35) * 0.14;
      camera.position.y = BASE_CAM_Y + Math.cos(elapsed * 0.28) * 0.12;
      camera.position.z = BASE_CAM_Z + smoothMouse.y * 0.32;
      camera.lookAt(0, 0, 0);

      // Animate organic flickering flames & firelights
      for (const f of handles.flames) {
        const t = elapsed * 7.5 + f.phase;
        const flick1 = Math.sin(t) * 0.14 + Math.sin(t * 2.3 + 1.1) * 0.09;
        const flick2 = Math.cos(t * 1.7 + 0.4) * 0.11;
        f.outer.scale.set(1 + flick2 * 0.6, 1 + flick1 * 1.35, 1 - flick2 * 0.6);
        f.outer.rotation.z = Math.sin(t * 0.9) * 0.14;
        f.mid.scale.set(1 - flick2 * 0.5, 1 + flick1 * 1.1, 1 + flick2 * 0.5);
        f.mid.rotation.z = -Math.sin(t * 1.15) * 0.11;
        f.core.scale.set(1, 1 + flick1 * 0.85, 1);
        if (f.light) {
          f.light.intensity = f.baseLightIntensity * (0.86 + flick1 * 0.95);
        }
      }

      // Animate particle systems (embers, rain, sandstorm, petals, dust)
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
            x += Math.sin(elapsed * 2.1 + i) * 0.22 * dt;
          }
          // Wrap around bounds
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

      // Spinners (clockwork gears, runes, statue)
      for (const sp of handles.spinners) {
        sp.obj.rotation.z += sp.speedY * dt;
      }

      // Pulsing emissive materials
      for (const p of handles.pulsers) {
        if ('emissiveIntensity' in p.mat) {
          p.mat.emissiveIntensity = p.base + Math.sin(elapsed * p.speed + p.phase) * p.amp;
        }
      }

      // Drifting fog planes
      for (const d of handles.drifters) {
        d.obj.position.x = d.baseX + Math.sin(elapsed * d.speed + d.phase) * d.ampX;
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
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
