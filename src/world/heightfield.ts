import { Noise } from '../util/noise';
import { clamp, distToPolyline, inverseLerp, lerp, smooth, smoothstep } from '../util/math';
import type { Pt } from '../util/math';
import { GRID, MAX_H, REGION, WORLD } from '../config';
import { LANES, MACRO, RIDGES, RIVERS, STAMPS } from './worldData';
import type { RiverDef } from './worldData';

function chaikin(p: Pt[]): Pt[] {
  const o: Pt[] = [p[0]];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i], b = p[i + 1];
    o.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]]);
    o.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
  }
  o.push(p[p.length - 1]);
  return o;
}

const CELL = 128;
const ck = (cx: number, cz: number): number => (cx + 64) * 4096 + (cz + 64);

/** Сглаженная река: плотные точки, профиль уровня воды (течёт только вниз), сетка для быстрых запросов. */
export class RiverCurve {
  readonly w: number;
  readonly depth: number;
  readonly xs: number[] = [];
  readonly zs: number[] = [];
  readonly ys: number[] = [];
  qd = 0;   // результат nearest(): расстояние до оси
  qy = 0;   // результат nearest(): уровень воды
  private grid = new Map<number, number[]>();
  private minX = Infinity; private maxX = -Infinity; private minZ = Infinity; private maxZ = -Infinity;

  constructor(def: RiverDef, dry: (x: number, z: number) => number) {
    this.w = def.w;
    this.depth = def.depth;
    let pts: Pt[] = def.pts.map((p) => [p[0], p[1]] as Pt);
    for (let k = 0; k < 3; k++) pts = chaikin(pts);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(1, Math.round(len / 10));
      for (let k = 0; k < n; k++) {
        this.xs.push(lerp(a[0], b[0], k / n));
        this.zs.push(lerp(a[1], b[1], k / n));
      }
    }
    this.xs.push(pts[pts.length - 1][0]);
    this.zs.push(pts[pts.length - 1][1]);

    const n = this.xs.length;
    const raw = this.xs.map((x, i) => dry(x, this.zs[i]));
    for (let i = 0; i < n; i++) {
      let s = 0, c = 0;
      for (let k = -6; k <= 6; k++) {
        const j = i + k;
        if (j >= 0 && j < n) { s += raw[j]; c++; }
      }
      let y = s / c - def.depth * 0.35;
      if (i > 0) y = Math.min(y, this.ys[i - 1] - 0.01);
      this.ys.push(y);
    }
    for (let i = 0; i < n; i++) {
      const x = this.xs[i], z = this.zs[i];
      this.minX = Math.min(this.minX, x); this.maxX = Math.max(this.maxX, x);
      this.minZ = Math.min(this.minZ, z); this.maxZ = Math.max(this.maxZ, z);
      const key = ck(Math.floor(x / CELL), Math.floor(z / CELL));
      const list = this.grid.get(key);
      if (list) list.push(i); else this.grid.set(key, [i]);
    }
  }

  nearest(px: number, pz: number): boolean {
    const m = 300;
    if (px < this.minX - m || px > this.maxX + m || pz < this.minZ - m || pz > this.maxZ + m) return false;
    const cx = Math.floor(px / CELL), cz = Math.floor(pz / CELL);
    let best = Infinity, by = 0;
    const n = this.xs.length;
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const list = this.grid.get(ck(cx + dx, cz + dz));
        if (!list) continue;
        for (let q = 0; q < list.length; q++) {
          const i = list[q];
          for (let s = i - 1; s <= i; s++) {
            if (s < 0 || s + 1 >= n) continue;
            const ax = this.xs[s], az = this.zs[s];
            const abx = this.xs[s + 1] - ax, abz = this.zs[s + 1] - az;
            const l2 = abx * abx + abz * abz;
            let t = l2 > 1e-6 ? ((px - ax) * abx + (pz - az) * abz) / l2 : 0;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const ex = px - (ax + abx * t), ez = pz - (az + abz * t);
            const d = ex * ex + ez * ez;
            if (d < best) { best = d; by = lerp(this.ys[s], this.ys[s + 1], t); }
          }
        }
      }
    }
    if (best === Infinity) return false;
    this.qd = Math.sqrt(best);
    this.qy = by;
    return true;
  }
}

export interface Bridge { x: number; z: number; ang: number; hl: number; hw: number; y: number }

export class Heightfield {
  readonly noise: Noise;
  readonly rivers: RiverCurve[] = [];
  bridges: Bridge[] = [];
  private stampBase: number[] = [];

  constructor(seed: number) {
    this.noise = new Noise(seed);
    this.stampBase = STAMPS.map((s) => this.baseHeight(s.x, s.z));
    for (const d of RIVERS) this.rivers.push(new RiverCurve(d, (x, z) => this.dryHeight(x, z)));
  }

  private macro(x: number, z: number): number {
    const u = clamp(x / REGION, 0, GRID - 1e-4), v = clamp(z / REGION, 0, GRID - 1e-4);
    const ix = Math.floor(u), iz = Math.floor(v);
    const tx = smooth(u - ix), tz = smooth(v - iz);
    const W = GRID + 1;
    const a = MACRO[iz * W + ix], b = MACRO[iz * W + ix + 1];
    const c = MACRO[(iz + 1) * W + ix], d = MACRO[(iz + 1) * W + ix + 1];
    return lerp(lerp(a, b, tx), lerp(c, d, tx), tz);
  }

  baseHeight(x: number, z: number): number {
    const n = this.noise;
    const m = this.macro(x, z);
    const mask = smoothstep(0.30, 0.75, m);
    let h = m * MAX_H;
    h += (n.fbm(x * 0.0012, z * 0.0012, 4) - 0.5) * 0.16 * MAX_H * (0.35 + 0.65 * mask);
    if (mask > 0.001) h += n.ridged(x * 0.0022, z * 0.0022, 5) * 0.2 * MAX_H * mask;
    h += (n.fbm(x * 0.012, z * 0.012, 3) - 0.5) * 12 * (0.4 + 0.6 * mask);

    for (let i = 0; i < RIDGES.length; i++) {
      const r = RIDGES[i];
      const d = distToPolyline(x, z, r.pts);
      if (d >= r.w) continue;
      const t = 1 - smooth(d / r.w);
      const mod = 0.65 + 0.7 * n.perlin(x * 0.004 + 11, z * 0.004 + 7);
      const jag = 0.85 + 0.3 * n.perlin(x * 0.02 + 3, z * 0.02 + 5);
      h += r.h * t * mod * jag;
    }

    // горная кайма по краям мира
    const edge = Math.min(x, WORLD - x, z, WORLD - z);
    h += 330 * smoothstep(250, -250, edge) * (0.7 + 0.6 * n.perlin(x * 0.003 + 40, z * 0.003 + 40));
    return h;
  }

  dryHeight(x: number, z: number): number {
    let h = this.baseHeight(x, z);
    for (let i = 0; i < STAMPS.length; i++) {
      const s = STAMPS[i];
      const d = Math.hypot(x - s.x, z - s.z);
      if (d >= s.r + s.f) continue;
      const w = d <= s.r ? 1 : 1 - smooth((d - s.r) / s.f);
      h = lerp(h, s.abs ? s.h : this.stampBase[i] + s.h, w);
    }
    return Math.max(h, 2);
  }

  /** Высота рельефа (с руслами рек). */
  height(x: number, z: number): number {
    let h = this.dryHeight(x, z);
    for (let i = 0; i < this.rivers.length; i++) {
      const r = this.rivers[i];
      if (!r.nearest(x, z)) continue;
      const reach = r.w * 3.4;
      if (r.qd >= reach) continue;
      const t = smooth(inverseLerp(reach, r.w * 0.5, r.qd));
      h = lerp(h, r.qy - 2.4, t);
    }
    return h;
  }

  /** Высота поверхности для ходьбы (учитывает мосты). */
  ground(x: number, z: number): number {
    const h = this.height(x, z);
    for (let i = 0; i < this.bridges.length; i++) {
      const b = this.bridges[i];
      const dx = x - b.x, dz = z - b.z;
      const c = Math.cos(b.ang), s = Math.sin(b.ang);
      const along = dx * s + dz * c;
      const across = dx * c - dz * s;
      if (Math.abs(along) < b.hl && Math.abs(across) < b.hw) return Math.max(h, b.y);
    }
    return h;
  }

  inWater(x: number, z: number): boolean {
    if (this.height(x, z) < 82) return true;
    for (let i = 0; i < this.rivers.length; i++) {
      const r = this.rivers[i];
      if (r.nearest(x, z) && r.qd < r.w * 0.55) return true;
    }
    return false;
  }

  /** 0..1, 1 — у самой воды. */
  riverProx(x: number, z: number): number {
    let best = 0;
    for (let i = 0; i < this.rivers.length; i++) {
      const r = this.rivers[i];
      if (!r.nearest(x, z)) continue;
      best = Math.max(best, inverseLerp(r.w * 3, r.w * 0.8, r.qd));
    }
    return best;
  }

  /** 0..1, 1 — на дороге (маршрут врагов). */
  roadProx(x: number, z: number): number {
    let best = Infinity;
    for (const id of ['N', 'E', 'S', 'W'] as const) best = Math.min(best, distToPolyline(x, z, LANES[id]));
    return inverseLerp(11, 4, best);
  }

  inClearing(x: number, z: number): boolean {
    for (let i = 0; i < STAMPS.length; i++) {
      const s = STAMPS[i];
      if (s.abs) continue;
      if (Math.hypot(x - s.x, z - s.z) < s.r + s.f * 0.5) return true;
    }
    return false;
  }

  forestMask(x: number, z: number, bias: number): number {
    let n = this.noise.fbm(x * 0.0035, z * 0.0035, 3);
    n += (this.noise.perlin(x * 0.03 + 9, z * 0.03 + 4) - 0.5) * 0.08;
    return smoothstep(0, 1, inverseLerp(0.56 - bias, 0.7 - bias, n));
  }

  /** Уклон (dh/ds) по центральным разностям. */
  slope(x: number, z: number): number {
    const d = 2;
    const dx = (this.height(x + d, z) - this.height(x - d, z)) / (2 * d);
    const dz = (this.height(x, z + d) - this.height(x, z - d)) / (2 * d);
    return Math.hypot(dx, dz);
  }
}
