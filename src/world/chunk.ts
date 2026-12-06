import * as THREE from 'three';
import { CHUNK, CHUNK_SEGS, MAX_H, WATER_Y } from '../config';
import { hash2, inverseLerp, mulberry32, smoothstep } from '../util/math';
import type { Assets } from './assets';
import type { Heightfield } from './heightfield';
import { FORTRESS_POS, LANES } from './worldData';

export type NodeKind = 'wood' | 'stone' | 'gold';
export interface NodeSpec { kind: NodeKind; x: number; z: number }

export interface ChunkResult {
  group: THREE.Group;
  nodes: NodeSpec[];
  dispose: () => void;
  shadowMeshes: THREE.InstancedMesh[];
}

const tmpColor = new THREE.Color();
const C = {
  grassA: new THREE.Color(0x4f7d2c), grassB: new THREE.Color(0x6a9433), forest: new THREE.Color(0x2f5a26),
  dirt: new THREE.Color(0x7d6446), rock: new THREE.Color(0x77736c), rockDark: new THREE.Color(0x58554f),
  snow: new THREE.Color(0xeef2f6), sand: new THREE.Color(0x9d9068), dry: new THREE.Color(0x8d8a4a),
};

export function buildChunk(hf: Heightfield, A: Assets, cx: number, cz: number, distToPlayer: number): ChunkResult {
  const n = CHUNK_SEGS, step = CHUNK / n, ox = cx * CHUNK, oz = cz * CHUNK;
  const W = n + 3;
  const H = new Float32Array(W * W);
  let minH = Infinity;
  for (let j = -1; j <= n + 1; j++) {
    for (let i = -1; i <= n + 1; i++) {
      const h = hf.height(ox + i * step, oz + j * step);
      H[(j + 1) * W + (i + 1)] = h;
      if (i >= 0 && i <= n && j >= 0 && j <= n && h < minH) minH = h;
    }
  }
  const hAt = (i: number, j: number) => H[(j + 1) * W + (i + 1)];

  const vc = (n + 1) * (n + 1);
  const pos = new Float32Array(vc * 3), nor = new Float32Array(vc * 3), col = new Float32Array(vc * 3), uv = new Float32Array(vc * 2);
  let v = 0;
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++, v++) {
      const wx = ox + i * step, wz = oz + j * step, h = hAt(i, j);
      pos[v * 3] = i * step; pos[v * 3 + 1] = h; pos[v * 3 + 2] = j * step;
      let nx = (hAt(i - 1, j) - hAt(i + 1, j)) / (2 * step), nz = (hAt(i, j - 1) - hAt(i, j + 1)) / (2 * step);
      const il = 1 / Math.hypot(nx, 1, nz);
      nx *= il; nz *= il; const ny = il;
      nor[v * 3] = nx; nor[v * 3 + 1] = ny; nor[v * 3 + 2] = nz;
      uv[v * 2] = wx / 10; uv[v * 2 + 1] = wz / 10;

      // цвет: трава / лес / камень / снег / земля у дорог и воды
      const noiseA = hf.noise.perlin(wx * 0.02, wz * 0.02);
      const forest = hf.forestMask(wx, wz, 0.05);
      tmpColor.copy(C.grassA).lerp(C.grassB, noiseA);
      tmpColor.lerp(C.dry, smoothstep(0.62, 0.9, hf.noise.perlin(wx * 0.006 + 20, wz * 0.006 + 20)) * 0.45);
      tmpColor.lerp(C.forest, forest * 0.7);
      const rock = smoothstep(0.78, 0.6, ny);
      tmpColor.lerp(rock > 0.5 ? C.rockDark : C.rock, rock);
      tmpColor.lerp(C.rock, smoothstep(330, 480, h + noiseA * 40) * 0.8);
      const snow = smoothstep(500, 580, h + (noiseA - 0.5) * 50) * (1 - rock * 0.6);
      tmpColor.lerp(C.snow, snow);
      tmpColor.lerp(C.sand, hf.riverProx(wx, wz) * 0.8);
      tmpColor.lerp(C.dirt, hf.roadProx(wx, wz) * 0.9);
      col[v * 3] = tmpColor.r; col[v * 3 + 1] = tmpColor.g; col[v * 3 + 2] = tmpColor.b;
    }
  }
  const idx = new Uint32Array(n * n * 6);
  let q = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i, b = a + 1, c = a + (n + 1), d = c + 1;
      idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  const terrain = new THREE.Mesh(geo, A.terrainMat);
  terrain.receiveShadow = true;

  const group = new THREE.Group();
  group.position.set(ox, 0, oz);
  group.add(terrain);
  const disposables: THREE.BufferGeometry[] = [geo];

  // вода: озёра/впадины
  if (minH < WATER_Y - 0.5) {
    const g = new THREE.PlaneGeometry(CHUNK, CHUNK);
    g.rotateX(-Math.PI / 2); g.translate(CHUNK / 2, WATER_Y, CHUNK / 2);
    const m = new THREE.Mesh(g, A.lakeMat);
    m.renderOrder = 1;
    group.add(m); disposables.push(g);
  }

  // реки
  for (const r of hf.rivers) {
    const p: number[] = [], u: number[] = [], ind: number[] = [];
    let vi = 0, acc = 0, last = -2;
    for (let i = 0; i < r.xs.length - 1; i++) {
      const x0 = r.xs[i], z0 = r.zs[i];
      acc += 10;
      if (x0 < ox - 12 || x0 > ox + CHUNK + 12 || z0 < oz - 12 || z0 > oz + CHUNK + 12) continue;
      const dx = r.xs[i + 1] - x0, dz = r.zs[i + 1] - z0, l = Math.hypot(dx, dz) || 1;
      const px = -dz / l, pz = dx / l, hw = r.w * 1.05;
      const y = r.ys[i] + 0.05;
      p.push(x0 - ox + px * hw, y, z0 - oz + pz * hw, x0 - ox - px * hw, y, z0 - oz - pz * hw);
      u.push(0, acc / 14, 1, acc / 14);
      if (last === i - 1 && vi > 0) {
        const a = vi * 2 - 2;
        ind.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      last = i;
      vi++;
    }
    if (ind.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
      g.setIndex(ind); g.computeVertexNormals();
      // нормали вниз → переворачиваем порядок вершин при необходимости
      const nrm = g.getAttribute('normal');
      if (nrm.getY(0) < 0) { const ii = g.index!; for (let k = 0; k < ii.count; k += 3) { const t = ii.getX(k + 1); ii.setX(k + 1, ii.getX(k + 2)); ii.setX(k + 2, t); } }
      const m = new THREE.Mesh(g, A.riverMat);
      m.renderOrder = 1;
      group.add(m); disposables.push(g);
    }
  }

  // растительность и ресурсы
  const rnd = mulberry32(Math.floor(hash2(cx, cz, 7) * 1e9));
  const near = distToPlayer < 450;
  const spacing = near ? 8.5 : 12;
  const treesA: THREE.Matrix4[] = [], treesB: THREE.Matrix4[] = [], rocks: THREE.Matrix4[] = [];
  const cA: THREE.Color[] = [], cB: THREE.Color[] = [], cR: THREE.Color[] = [];
  const dummy = new THREE.Object3D();
  const nodes: NodeSpec[] = [];
  const cnt = Math.floor(CHUNK / spacing);
  for (let j = 0; j < cnt; j++) {
    for (let i = 0; i < cnt; i++) {
      const wx = ox + (i + rnd()) * spacing, wz = oz + (j + rnd()) * spacing;
      const h = hf.height(wx, wz);
      if (h < WATER_Y + 3 || hf.inClearing(wx, wz)) continue;
      if (hf.riverProx(wx, wz) > 0.05 || hf.roadProx(wx, wz) > 0.05) continue;
      const sl = hf.slope(wx, wz);
      const f = hf.forestMask(wx, wz, 0.05);
      const rr = rnd();
      if (sl > 0.75 && rr < 0.35) {          // камни на склонах
        dummy.position.set(wx - ox, h - 0.3, wz - oz);
        const s = 1.2 + rnd() * 2.8;
        dummy.scale.set(s, s * (0.7 + rnd() * 0.5), s); dummy.rotation.set(0, rnd() * 6.28, 0); dummy.updateMatrix();
        rocks.push(dummy.matrix.clone()); cR.push(tmpColor.clone().setHSL(0.1, 0.05, 0.4 + rnd() * 0.15));
        continue;
      }
      if (sl > 0.6 || h > 520) continue;
      if (rnd() > f * (near ? 1 : 0.7)) continue;
      const scale = 0.8 + rnd() * 0.7;
      dummy.position.set(wx - ox, h - 0.2, wz - oz);
      dummy.scale.set(scale, scale * (0.9 + rnd() * 0.3), scale);
      dummy.rotation.set(0, rnd() * 6.28, 0); dummy.updateMatrix();
      const broad = h < 190 && hf.noise.perlin(wx * 0.01 + 50, wz * 0.01) > 0.55;
      if (broad) { treesB.push(dummy.matrix.clone()); cB.push(tmpColor.clone().setHSL(0.22 + rnd() * 0.08, 0.4, 0.42 + rnd() * 0.18)); }
      else { treesA.push(dummy.matrix.clone()); cA.push(tmpColor.clone().setHSL(0.33 + rnd() * 0.04, 0.4, 0.4 + rnd() * 0.18)); }
    }
  }
  const shadowMeshes: THREE.InstancedMesh[] = [];
  const inst = (geo: THREE.BufferGeometry, mats: THREE.Matrix4[], cols: THREE.Color[]) => {
    if (!mats.length) return;
    const m = new THREE.InstancedMesh(geo, A.propMat, mats.length);
    for (let k = 0; k < mats.length; k++) { m.setMatrixAt(k, mats[k]); m.setColorAt(k, cols[k]); }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    m.castShadow = near; m.receiveShadow = true;
    group.add(m); shadowMeshes.push(m);
  };
  inst(near ? A.spruceHi : A.spruceLo, treesA, cA);
  inst(near ? A.broadHi : A.broadLo, treesB, cB);
  inst(A.rock, rocks, cR);

  // ресурсные точки (детерминированно)
  const fd = Math.hypot(ox + CHUNK / 2 - FORTRESS_POS[0], oz + CHUNK / 2 - FORTRESS_POS[1]);
  const want = fd < 500 ? 4 : hash2(cx, cz, 3) < 0.7 ? 2 : 1;
  for (let k = 0, tries = 0; k < want && tries < 40; tries++) {
    const wx = ox + 10 + rnd() * (CHUNK - 20), wz = oz + 10 + rnd() * (CHUNK - 20);
    const h = hf.height(wx, wz);
    if (h < WATER_Y + 4 || hf.slope(wx, wz) > 0.45 || hf.inClearing(wx, wz) || hf.riverProx(wx, wz) > 0.05 || hf.roadProx(wx, wz) > 0.02) continue;
    const dl = Math.min(...Object.values(LANES).map((l) => Math.hypot(wx - l[0][0], wz - l[0][1])));
    if (dl < 40) continue;
    const f = hf.forestMask(wx, wz, 0.05);
    const roll = rnd();
    const kind: NodeKind = roll < 0.18 ? 'gold' : f > 0.35 ? 'wood' : h > 230 || roll < 0.55 ? 'stone' : 'wood';
    nodes.push({ kind, x: wx, z: wz });
    k++;
  }
  void inverseLerp; void MAX_H;

  return {
    group, nodes, shadowMeshes,
    dispose: () => { for (const g of disposables) g.dispose(); for (const m of shadowMeshes) m.dispose(); },
  };
}
