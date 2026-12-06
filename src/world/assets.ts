import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../util/math';

function canvasTex(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void, repeat = 1, srgb = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Окрашивает геометрию одним цветом (неиндексированная, с атрибутом color). */
export function colored(geo: THREE.BufferGeometry, color: number, gradient = 0): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const pos = g.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const base = new THREE.Color(color);
  g.computeBoundingBox();
  const y0 = g.boundingBox!.min.y, y1 = g.boundingBox!.max.y;
  for (let i = 0; i < pos.count; i++) {
    const k = 1 + gradient * (((pos.getY(i) - y0) / Math.max(0.001, y1 - y0)) - 0.5);
    col[i * 3] = base.r * k; col[i * 3 + 1] = base.g * k; col[i * 3 + 2] = base.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function cone(r: number, h: number, y: number, seg: number, color: number): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(r, h, seg);
  g.translate(0, y + h / 2, 0);
  return colored(g, color, 0.5);
}
function cyl(r0: number, r1: number, h: number, y: number, seg: number, color: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg);
  g.translate(0, y + h / 2, 0);
  return colored(g, color, 0.3);
}
function blob(r: number, x: number, y: number, z: number, color: number, sx = 1, sy = 0.85): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, 1);
  const p = g.getAttribute('position');
  // смещение зависит только от позиции вершины → общие вершины смещаются одинаково (без разрывов)
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
    const h = Math.sin(px * 12.9898 + py * 78.233 + pz * 37.719 + x * 3.1 + y * 1.7) * 43758.5453;
    const k = 0.88 + (h - Math.floor(h)) * 0.24;
    p.setXYZ(i, px * k * sx, py * k * sy, pz * k * sx);
  }
  g.translate(x, y, z);
  g.computeVertexNormals();
  return colored(g, color, 0.45);
}

export interface Assets {
  terrainMat: THREE.MeshStandardMaterial;
  riverMat: THREE.MeshStandardMaterial;
  lakeMat: THREE.MeshStandardMaterial;
  propMat: THREE.MeshStandardMaterial;     // деревья/камни (vertex colors)
  stone: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  darkWood: THREE.MeshStandardMaterial;
  plaster: THREE.MeshStandardMaterial;
  roofRed: THREE.MeshStandardMaterial;
  roofBlue: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  banner: THREE.MeshStandardMaterial;
  enemyBanner: THREE.MeshStandardMaterial;
  glow: THREE.MeshBasicMaterial;
  spruceHi: THREE.BufferGeometry; spruceLo: THREE.BufferGeometry;
  broadHi: THREE.BufferGeometry; broadLo: THREE.BufferGeometry;
  rock: THREE.BufferGeometry;
  waterTextures: THREE.Texture[];
}

export function createAssets(): Assets {
  const detail = canvasTex(256, (g, s) => {
    const rnd = mulberry32(5);
    g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 5000; i++) {
      const v = 170 + Math.floor(rnd() * 80);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(rnd() * s, rnd() * s, 1 + rnd() * 3, 1 + rnd() * 3);
    }
  });
  const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: detail, roughness: 0.96, metalness: 0 });

  const ripple = canvasTex(128, (g, s) => {
    g.fillStyle = '#9fc4d6'; g.fillRect(0, 0, s, s);
    const rnd = mulberry32(9);
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2;
    for (let i = 0; i < 40; i++) {
      const x = rnd() * s, y = rnd() * s, w = 8 + rnd() * 18;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y - 4, x + w, y); g.stroke();
    }
  });
  const lakeTex = ripple.clone(); lakeTex.needsUpdate = true; lakeTex.repeat.set(40, 40);
  const riverTex = ripple; riverTex.repeat.set(1, 1);
  const wmat = (map: THREE.Texture) => new THREE.MeshStandardMaterial({
    color: 0x4f93b4, map, transparent: true, opacity: 0.82, roughness: 0.12, metalness: 0.25, depthWrite: false,
  });

  const stoneTex = canvasTex(256, (g, s) => {
    const rnd = mulberry32(21);
    g.fillStyle = '#8c8780'; g.fillRect(0, 0, s, s);
    const rows = 8, rh = s / rows;
    for (let r = 0; r < rows; r++) {
      let x = (r % 2) * 16;
      while (x < s) {
        const w = 28 + rnd() * 30;
        const v = 120 + Math.floor(rnd() * 40);
        g.fillStyle = `rgb(${v},${v - 3},${v - 8})`;
        g.fillRect(x + 1, r * rh + 1, w - 2, rh - 2);
        x += w;
      }
    }
  }, 2);
  const woodTex = canvasTex(128, (g, s) => {
    const rnd = mulberry32(33);
    for (let i = 0; i < 8; i++) {
      const v = 95 + Math.floor(rnd() * 30);
      g.fillStyle = `rgb(${v + 20},${v},${v - 40})`;
      g.fillRect(0, i * s / 8, s, s / 8 - 1);
    }
  }, 2);

  const std = (color: number, rough = 0.85, map?: THREE.Texture) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.02, map: map ?? null });

  // Знамёна
  const bannerTex = canvasTex(128, (g, s) => {
    g.fillStyle = '#23428f'; g.fillRect(0, 0, s, s);
    g.fillStyle = '#e0b84a';
    g.fillRect(0, 0, s, 8); g.fillRect(0, s - 8, s, 8);
    g.beginPath(); g.moveTo(s / 2, 22); g.quadraticCurveTo(s / 2 + 28, 52, s / 2, 92); g.quadraticCurveTo(s / 2 - 28, 52, s / 2, 22); g.fill();
    g.fillRect(s / 2 - 22, 78, 44, 7);
  });
  const enemyTex = canvasTex(64, (g, s) => {
    g.fillStyle = '#7a1414'; g.fillRect(0, 0, s, s);
    g.fillStyle = '#1b1b1b'; g.beginPath(); g.moveTo(8, 8); g.lineTo(s - 8, s * 0.5); g.lineTo(8, s - 8); g.fill();
  });

  // Деревья (ель)
  const spruceHi = mergeGeometries([
    cyl(0.3, 0.22, 1.8, 0, 6, 0x4e3a28),
    cone(2.5, 3.8, 1.6, 8, 0x2b5a30), cone(2.0, 3.4, 3.4, 8, 0x2f6434), cone(1.35, 3.0, 5.2, 8, 0x366e38),
  ], false)!;
  const spruceLo = mergeGeometries([cone(2.3, 5.5, 1.2, 5, 0x2f6434), cone(1.4, 4.5, 4.3, 5, 0x366e38)], false)!;
  const broadHi = mergeGeometries([
    cyl(0.4, 0.3, 3.0, 0, 6, 0x5b4330),
    blob(2.6, 0, 4.6, 0, 0x4f8a3a), blob(2.0, 1.4, 5.6, 0.6, 0x5c9a44), blob(1.9, -1.2, 5.2, -0.8, 0x468232),
  ], false)!;
  const broadLo = mergeGeometries([cyl(0.4, 0.3, 3.0, 0, 5, 0x5b4330), blob(3.0, 0, 5.0, 0, 0x4f8a3a, 1, 0.9)], false)!;
  const rock = blob(1, 0, 0.35, 0, 0x8d8a84, 1.2, 0.8);

  return {
    terrainMat,
    riverMat: wmat(riverTex), lakeMat: wmat(lakeTex),
    propMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true }),
    stone: std(0xffffff, 0.92, stoneTex), wood: std(0xffffff, 0.9, woodTex), darkWood: std(0x4a3524),
    plaster: std(0xe2d6bd), roofRed: std(0x9c4a32), roofBlue: std(0x3a5a88), metal: std(0x8e9199, 0.45),
    gold: new THREE.MeshStandardMaterial({ color: 0xe0b84a, roughness: 0.35, metalness: 0.7 }),
    banner: new THREE.MeshStandardMaterial({ map: bannerTex, side: THREE.DoubleSide, roughness: 0.9 }),
    enemyBanner: new THREE.MeshStandardMaterial({ map: enemyTex, side: THREE.DoubleSide, roughness: 0.9 }),
    glow: new THREE.MeshBasicMaterial({ color: 0xffb347 }),
    spruceHi, spruceLo, broadHi, broadLo, rock,
    waterTextures: [riverTex, lakeTex],
  };
}
