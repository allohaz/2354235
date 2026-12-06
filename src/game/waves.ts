import { PREP_TIME, WAVE_COUNT } from '../config';
import type { EnemyKind } from '../config';
import { LANE_LABEL } from '../world/worldData';
import type { LaneId } from '../world/worldData';
import type { Game } from './game';

interface Spawn { t: number; kind: EnemyKind; lane: LaneId }

export type WavePhase = 'prep' | 'running' | 'final' | 'done';

export class WaveDirector {
  wave = 0;                 // номер текущей волны (0 — подготовка)
  phase: WavePhase = 'prep';
  timer = PREP_TIME;        // prep: до старта; running: время с начала волны
  duration = 0;
  private queue: Spawn[] = [];
  spawned = 0;
  total = 0;

  constructor(private game: Game) {}

  static waveDuration(n: number): number { return Math.min(360, 150 + 30 * n); }   // 3:00 … 6:00

  private compose(n: number): Spawn[] {
    const lanes: LaneId[] = n === 1 ? ['S', 'W'] : n === 2 ? ['S', 'W', 'E'] : ['S', 'W', 'E', 'N'];
    const dur = WaveDirector.waveDuration(n);
    const units: EnemyKind[] = [];
    const goblins = 6 + n * 3, orcs = n >= 2 ? 2 + n * 2 : 0, brutes = n >= 4 ? n - 3 : 0, rams = n >= 5 ? n - 4 : 0;
    for (let i = 0; i < goblins; i++) units.push('goblin');
    for (let i = 0; i < orcs; i++) units.push('orc');
    for (let i = 0; i < brutes; i++) units.push('brute');
    for (let i = 0; i < rams; i++) units.push('ram');
    const out: Spawn[] = [];
    const span = dur * 0.6;
    units.forEach((kind, i) => {
      const lane = kind === 'ram' ? (i % 2 ? 'N' : 'E') : lanes[(i * 7 + n) % lanes.length];
      out.push({ t: (i / units.length) * span + Math.random() * 3, kind, lane });
    });
    return out.sort((a, b) => a.t - b.t);
  }

  startWave(): void {
    this.wave++;
    this.phase = 'running';
    this.timer = 0;
    this.duration = WaveDirector.waveDuration(this.wave);
    this.queue = this.compose(this.wave);
    this.total = this.queue.length;
    this.spawned = 0;
    const lanes = Array.from(new Set(this.queue.map((q) => LANE_LABEL[q.lane])));
    this.game.hud.toast(`Волна ${this.wave}/${WAVE_COUNT}: враги с ${lanes.join(', ')}!`, 5);
  }

  get canCallEarly(): boolean {
    return this.phase === 'prep' || (this.phase === 'running' && this.queue.length === 0 && this.game.enemies.count === 0 && this.wave < WAVE_COUNT);
  }

  callEarly(): void {
    if (!this.canCallEarly) return;
    if (this.phase === 'running') this.game.res.gold += 50;
    this.startWave();
  }

  update(dt: number): void {
    if (this.phase === 'prep') {
      this.timer -= dt;
      if (this.timer <= 0) this.startWave();
    } else if (this.phase === 'running') {
      this.timer += dt;
      while (this.queue.length && this.queue[0].t <= this.timer) {
        const s = this.queue.shift()!;
        this.game.enemies.spawn(s.kind, s.lane);
        this.spawned++;
      }
      if (this.timer >= this.duration) {
        if (this.wave >= WAVE_COUNT) this.phase = 'final';
        else this.startWave();
      }
    } else if (this.phase === 'final') {
      if (this.queue.length === 0 && this.game.enemies.count === 0) { this.phase = 'done'; this.game.win(); }
    }
  }
}
