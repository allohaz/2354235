import * as THREE from 'three';
import { FORTRESS_HP, FORTRESS_RADIUS } from '../config';
import { distToPolyline, mulberry32, polylineLength, pointAlong } from '../util/math';
import type { Assets } from './assets';
import type { Heightfield } from './heightfield';
import { FORTRESS_POS, LANES, VILLAGE_POS } from './worldData';
import type { LaneId } from './worldData';

function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}
function cylinder(r0: number, r1: number, h: number, mat: THREE.Material, seg = 14, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, h, seg), mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}
function coneMesh(r: number, h: number, mat: THREE.Material, seg: number, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = true;
  return m;
}

export class Fortress {
  readonly group = new THREE.Group();
  readonly pos = new THREE.Vector3();
  readonly radius = FORTRESS_RADIUS;
  readonly maxHp = FORTRESS_HP;
  hp = FORTRESS_HP;
  readonly flames: THREE.Mesh[] = [];
  readonly banners: THREE.Mesh[] = [];
  readonly baseY: number;

  constructor(hf: Heightfield, A: Assets) {
    const [fx, fz] = FORTRESS_POS;
    this.baseY = hf.height(fx, fz);
    this.pos.set(fx, this.baseY, fz);
    this.group.position.copy(this.pos);
    const g = this.group;

    // двор
    const floor = cylinder(26, 26, 0.5, A.stone, 40, 0, -0.1, 0);
    g.add(floor);

    // центральный донжон
    g.add(cylinder(7.5, 6.8, 20, A.stone, 16, 0, 0, 2));
    g.add(cylinder(8.8, 8.8, 1.6, A.stone, 16, 0, 20, 2));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.add(box(1.9, 1.7, 1.5, A.stone, Math.cos(a) * 8.6, 21.6, 2 + Math.sin(a) * 8.6));
    }
    g.add(coneMesh(7.4, 9, A.roofBlue, 16, 0, 21.6, 2));
    const pole = cylinder(0.12, 0.12, 6, A.darkWood, 6, 0, 30.4, 2);
    g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(4, 2.4), A.banner);
    flag.position.set(2.1, 34, 2); flag.castShadow = true; g.add(flag); this.banners.push(flag);

    // стены с воротами на север (+Z)
    const R = 25.5, segs = 16, len = 2 * R * Math.sin(Math.PI / segs) + 0.6;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const nx = Math.sin(a), nz = Math.cos(a);
      const isGate = nz > 0.96;     // ворота обращены к северу
      const wall = new THREE.Group();
      if (!isGate) {
        wall.add(box(len, 9, 2.6, A.stone, 0, 0, 0));
        for (let k = -1; k <= 1; k++) wall.add(box(1.5, 1.3, 2.6, A.stone, k * (len / 3), 9, 0));
      } else {
        wall.add(box(len, 3, 2.6, A.stone, 0, 6, 0));
        const door = box(len * 0.85, 6, 0.5, A.wood, 0, 0, 0.9);
        wall.add(door);
        wall.add(box(len, 1, 2.8, A.darkWood, 0, 9, 0));
      }
      wall.position.set(nx * R, 0, nz * R);
      wall.rotation.y = a;
      g.add(wall);
    }
    // угловые башни
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      const x = Math.sin(a) * 27, z = Math.cos(a) * 27;
      g.add(cylinder(4.6, 4.2, 15, A.stone, 14, x, 0, z));
      g.add(cylinder(5.2, 5.2, 1.2, A.stone, 14, x, 15, z));
      g.add(coneMesh(5.6, 6.5, A.roofBlue, 14, x, 16.2, z));
      const b = new THREE.Mesh(new THREE.PlaneGeometry(2, 5), A.banner);
      b.position.set(x + Math.sin(a) * 4.7, 9, z + Math.cos(a) * 4.7);
      b.rotation.y = a; g.add(b); this.banners.push(b);
    }
    // жаровни у ворот
    for (const sx of [-5.5, 5.5]) {
      g.add(cylinder(0.5, 0.9, 1.4, A.metal, 8, sx, 0, 27.5));
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.6, 6), A.glow);
      fl.position.set(sx, 2.2, 27.5); g.add(fl); this.flames.push(fl);
    }
    const light = new THREE.PointLight(0xffa24a, 90, 40, 2);
    light.position.set(0, 4, 24); g.add(light);
  }

  update(t: number): void {
    for (let i = 0; i < this.flames.length; i++) {
      this.flames[i].scale.set(1 + Math.sin(t * 9 + i) * 0.12, 1 + Math.sin(t * 13 + i * 2) * 0.2, 1);
    }
    for (let i = 0; i < this.banners.length; i++) this.banners[i].rotation.z = Math.sin(t * 2 + i) * 0.05;
  }
}

function house(A: Assets, rnd: () => number): THREE.Group {
  const h = new THREE.Group();
  const w = 5 + rnd() * 3, d = 5 + rnd() * 3, hh = 3 + rnd();
  h.add(box(w, 0.8, d, A.stone, 0, 0, 0));
  h.add(box(w - 0.2, hh, d - 0.2, A.plaster, 0, 0.8, 0));
  for (const sx of [-1, 1]) h.add(box(0.25, hh, d, A.darkWood, sx * (w / 2 - 0.1), 0.8, 0));
  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 2.8 + rnd(), 4), A.roofRed);
  roof.rotation.y = Math.PI / 4; roof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
  roof.position.y = 0.8 + hh + 1.5; roof.castShadow = true; h.add(roof);
  h.add(box(0.8, 2.6, 0.8, A.stone, w * 0.25, hh + 0.6, d * 0.2));
  h.add(box(1.0, 1.9, 0.2, A.darkWood, 0, 0.8, d / 2 - 0.05));
  const win = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), A.glow);
  win.position.set(w * 0.3, 2.2, d / 2 + 0.02); h.add(win);
  return h;
}

export class Village {
  readonly group = new THREE.Group();
  readonly blades = new THREE.Group();

  constructor(hf: Heightfield, A: Assets) {
    const rnd = mulberry32(77);
    const [cx, cz] = VILLAGE_POS;
    const placed: [number, number][] = [];
    for (let k = 0; k < 40 && placed.length < 9; k++) {
      const a = rnd() * Math.PI * 2, r = 22 + rnd() * 80;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (distToPolyline(x, z, LANES.N) < 14) continue;               // не на дороге
      if (placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < 16)) continue;
      placed.push([x, z]);
      const h = house(A, rnd);
      h.position.set(x, hf.height(x, z), z);
      h.rotation.y = rnd() * Math.PI * 2;
      this.group.add(h);
    }
    // колодец
    const wx = cx - 12, wz = cz + 10;
    const well = cylinder(1.4, 1.4, 1.1, A.stone, 12, wx, hf.height(wx, wz), wz);
    this.group.add(well);
    // мельница
    const mx = cx + 60, mz = cz - 30, my = hf.height(mx, mz);
    this.group.add(cylinder(3.6, 2.4, 10, A.plaster, 10, mx, my, mz));
    this.group.add(coneMesh(3.4, 4, A.roofRed, 10, mx, my + 10, mz));
    this.blades.position.set(mx, my + 8, mz + 2.6);
    for (let i = 0; i < 4; i++) {
      const bl = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 7), A.wood);
      bl.material = A.wood; bl.position.y = 0; bl.rotation.z = (i * Math.PI) / 2;
      const arm = new THREE.Group(); arm.rotation.z = (i * Math.PI) / 2;
      bl.position.set(0, 3.8, 0); bl.rotation.z = 0; arm.add(bl); this.blades.add(arm);
    }
    this.group.add(this.blades);
    // поля
    for (let i = 0; i < 3; i++) {
      const fx = cx - 70 + i * 22, fz = cz - 50, fy = hf.height(fx, fz);
      const f = new THREE.Mesh(new THREE.PlaneGeometry(18, 28), new THREE.MeshStandardMaterial({ color: i % 2 ? 0xc9a94a : 0xb89a3c, roughness: 1 }));
      f.rotation.x = -Math.PI / 2; f.position.set(fx, fy + 0.15, fz); f.receiveShadow = true;
      this.group.add(f);
    }
  }
  update(t: number): void { this.blades.rotation.z = t * 0.6; }
}

/** Мост через реку на маршруте E. Возвращает данные для hf.bridges. */
export function buildBridge(hf: Heightfield, A: Assets): { group: THREE.Group } {
  const group = new THREE.Group();
  const lane = LANES.E;
  const total = polylineLength(lane);
  let first = -1, last = -1;
  for (let s = 0; s < total; s += 2) {
    const [x, z] = pointAlong(lane, s);
    if (hf.inWater(x, z)) { if (first < 0) first = s; last = s; }
  }
  if (first < 0) return { group };
  const mid = (first + last) / 2;
  const [x, z, dx, dz] = pointAlong(lane, mid);
  const span = last - first + 26;
  const ang = Math.atan2(dx, dz);
  const y = Math.max(hf.height(x - dx * span * 0.5, z - dz * span * 0.5), hf.height(x + dx * span * 0.5, z + dz * span * 0.5)) + 1.2;
  const b = new THREE.Group();
  b.position.set(x, y, z); b.rotation.y = ang;
  b.add(box(7, 0.7, span, A.wood, 0, -0.7, 0));
  for (const sx of [-3.4, 3.4]) {
    b.add(box(0.5, 1.4, span, A.stone, sx, 0, 0));
  }
  for (let k = -2; k <= 2; k++) for (const sx of [-2.4, 2.4]) b.add(cylinder(0.9, 1.1, y - hf.height(x, z) + 6, A.stone, 8, sx, -(y - hf.height(x, z)) - 4, k * span * 0.22));
  group.add(b);
  hf.bridges.push({ x, z, ang, hl: span / 2, hw: 3.6, y });
  return { group };
}

/** Знаки мест появления врагов. */
export function buildSpawnMarkers(hf: Heightfield, A: Assets): THREE.Group {
  const g = new THREE.Group();
  (Object.keys(LANES) as LaneId[]).forEach((id) => {
    const [x, z] = LANES[id][0];
    const y = hf.height(x, z);
    for (let k = -1; k <= 1; k++) {
      const px = x + k * 5, pz = z + Math.abs(k) * 1.5;
      const py = hf.height(px, pz);
      g.add(cylinder(0.25, 0.3, 11, A.darkWood, 6, px, py, pz));
      const b = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5), A.enemyBanner);
      b.position.set(px + 1.4, py + 7.5, pz); b.castShadow = true; g.add(b);
    }
    const stone = cylinder(2.2, 1.6, 4, A.stone, 7, x, y - 0.2, z + 4);
    g.add(stone);
    const fire = new THREE.Mesh(new THREE.ConeGeometry(0.8, 2, 6), A.glow);
    fire.position.set(x, y + 5, z + 4); g.add(fire);
  });
  return g;
}
