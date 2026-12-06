import { CHUNK, LOAD_R, UNLOAD_R } from '../config';
import type { Game } from '../game/game';
import { buildChunk } from './chunk';
import type { ChunkResult } from './chunk';

interface Entry { res: ChunkResult; far: boolean; cx: number; cz: number }

const MIN_C = -2, MAX_C = 21;   // 2 чанка «за краем мира» — горная кайма

export class ChunkManager {
  private map = new Map<string, Entry>();
  private shadowTimer = 0;
  constructor(private game: Game) {}

  get loaded(): number { return this.map.size; }

  private rectDist(cx: number, cz: number, px: number, pz: number): number {
    const x0 = cx * CHUNK, z0 = cz * CHUNK;
    const dx = Math.max(x0 - px, 0, px - (x0 + CHUNK)), dz = Math.max(z0 - pz, 0, pz - (z0 + CHUNK));
    return Math.hypot(dx, dz);
  }

  /** Сколько чанков в радиусе r ещё не загружено. */
  missing(px: number, pz: number, r: number): number {
    let n = 0;
    const c0x = Math.floor((px - r) / CHUNK), c1x = Math.floor((px + r) / CHUNK);
    const c0z = Math.floor((pz - r) / CHUNK), c1z = Math.floor((pz + r) / CHUNK);
    for (let cz = Math.max(MIN_C, c0z); cz <= Math.min(MAX_C, c1z); cz++)
      for (let cx = Math.max(MIN_C, c0x); cx <= Math.min(MAX_C, c1x); cx++)
        if (this.rectDist(cx, cz, px, pz) < r && !this.map.has(`${cx},${cz}`)) n++;
    return n;
  }

  update(px: number, pz: number, budgetMs: number, dt: number): void {
    const g = this.game;
    // выгрузка далёких
    for (const [key, e] of this.map) {
      if (this.rectDist(e.cx, e.cz, px, pz) > UNLOAD_R) {
        g.scene.remove(e.res.group); e.res.dispose();
        g.resources.removeChunk(key);
        this.map.delete(key);
      }
    }
    // кандидаты на загрузку / перестройку (деталь вблизи)
    const cand: { cx: number; cz: number; d: number; rebuild: boolean }[] = [];
    const c0x = Math.floor((px - LOAD_R) / CHUNK), c1x = Math.floor((px + LOAD_R) / CHUNK);
    const c0z = Math.floor((pz - LOAD_R) / CHUNK), c1z = Math.floor((pz + LOAD_R) / CHUNK);
    for (let cz = Math.max(MIN_C, c0z); cz <= Math.min(MAX_C, c1z); cz++) {
      for (let cx = Math.max(MIN_C, c0x); cx <= Math.min(MAX_C, c1x); cx++) {
        const d = this.rectDist(cx, cz, px, pz);
        if (d >= LOAD_R) continue;
        const e = this.map.get(`${cx},${cz}`);
        if (!e) cand.push({ cx, cz, d, rebuild: false });
        else if (e.far && d < 360) cand.push({ cx, cz, d, rebuild: true });
      }
    }
    cand.sort((a, b) => a.d - b.d);
    const t0 = performance.now();
    for (let i = 0; i < cand.length; i++) {
      if (i > 0 && performance.now() - t0 > budgetMs) break;
      const c = cand[i];
      const key = `${c.cx},${c.cz}`;
      const far = c.d > 450;
      const old = this.map.get(key);
      if (old) { g.scene.remove(old.res.group); old.res.dispose(); }
      const res = buildChunk(g.hf, g.assets, c.cx, c.cz, c.d);
      g.scene.add(res.group);
      this.map.set(key, { res, far, cx: c.cx, cz: c.cz });
      if (!old) for (const n of res.nodes) g.resources.spawn(n.kind, n.x, n.z, key);
    }
    // тени деревьев — только рядом с игроком
    this.shadowTimer -= dt;
    if (this.shadowTimer <= 0) {
      this.shadowTimer = 0.7;
      for (const e of this.map.values()) {
        const near = this.rectDist(e.cx, e.cz, px, pz) < 170;
        for (const m of e.res.shadowMeshes) m.castShadow = near;
      }
    }
  }
}
