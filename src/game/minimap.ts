import { GRID, REGION, WORLD } from '../config';
import type { Heightfield } from '../world/heightfield';
import { FORTRESS_POS, LANES } from '../world/worldData';
import type { Game } from './game';

const SIZE = 200;

/** Миникарта: показывает только открытые регионы. Карта отражена по X, чтобы «вверх» (север) совпадал с взглядом камеры. */
export class Minimap {
  private canvas = document.getElementById('minimap') as HTMLCanvasElement;
  private ctx = this.canvas.getContext('2d')!;
  private bg = document.createElement('canvas');
  private bgCtx = this.bg.getContext('2d')!;

  constructor(private game: Game, private hf: Heightfield) {
    this.bg.width = this.bg.height = SIZE;
    this.bgCtx.fillStyle = '#05080c';
    this.bgCtx.fillRect(0, 0, SIZE, SIZE);
    this.canvas.width = this.canvas.height = SIZE;
  }

  private px(x: number): number { return (1 - x / WORLD) * SIZE; }
  private py(z: number): number { return (1 - z / WORLD) * SIZE; }

  /** Рисует открытый регион на фоне (один раз). */
  reveal(rx: number, ry: number): void {
    const cell = SIZE / GRID;
    const n = 36;
    const img = this.bgCtx.createImageData(n, n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = rx * REGION + ((i + 0.5) / n) * REGION, z = ry * REGION + ((j + 0.5) / n) * REGION;
        const h = this.hf.height(x, z);
        let r = 74, g = 110, b = 52;
        if (this.hf.inWater(x, z)) { r = 60; g = 120; b = 170; }
        else if (this.hf.roadProx(x, z) > 0.5) { r = 140; g = 110; b = 74; }
        else if (h > 480) { r = 230; g = 235; b = 240; }
        else if (h > 300) { r = 120; g = 116; b = 108; }
        else if (this.hf.forestMask(x, z, 0.05) > 0.5) { r = 40; g = 78; b = 40; }
        const sh = 0.85 + ((h % 40) / 40) * 0.2;
        // отражение по X и по Z (север сверху): пиксель (i,j) → экран
        const ox = n - 1 - i, oy = n - 1 - j;
        const k = (oy * n + ox) * 4;
        img.data[k] = r * sh; img.data[k + 1] = g * sh; img.data[k + 2] = b * sh; img.data[k + 3] = 255;
      }
    }
    const tmp = document.createElement('canvas'); tmp.width = tmp.height = n;
    tmp.getContext('2d')!.putImageData(img, 0, 0);
    this.bgCtx.imageSmoothingEnabled = true;
    this.bgCtx.drawImage(tmp, (GRID - 1 - rx) * cell, (GRID - 1 - ry) * cell, cell, cell);
  }

  draw(): void {
    const c = this.ctx, g = this.game;
    c.drawImage(this.bg, 0, 0);
    c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 1;
    for (let i = 1; i < GRID; i++) {
      const p = (i / GRID) * SIZE;
      c.beginPath(); c.moveTo(p, 0); c.lineTo(p, SIZE); c.moveTo(0, p); c.lineTo(SIZE, p); c.stroke();
    }
    // маршруты врагов в открытых регионах
    c.strokeStyle = 'rgba(200,60,50,0.55)'; c.lineWidth = 1.5;
    for (const id of ['N', 'E', 'S', 'W'] as const) {
      c.beginPath();
      LANES[id].forEach((p, i) => { const x = this.px(p[0]), y = this.py(p[1]); if (i === 0) c.moveTo(x, y); else c.lineTo(x, y); });
      c.stroke();
    }
    // крепость и башни
    c.fillStyle = '#ffd34a'; c.fillRect(this.px(FORTRESS_POS[0]) - 4, this.py(FORTRESS_POS[1]) - 4, 8, 8);
    c.fillStyle = '#5cd0ff';
    for (const t of g.towers.towers) c.fillRect(this.px(t.pos.x) - 2, this.py(t.pos.z) - 2, 4, 4);
    // враги
    c.fillStyle = '#ff3b2f';
    for (const e of g.enemies.list) c.fillRect(this.px(e.pos.x) - 1.5, this.py(e.pos.z) - 1.5, 3, 3);
    // игрок и направление взгляда
    const px = this.px(g.player.pos.x), py = this.py(g.player.pos.z);
    const a = g.player.camYaw;
    c.save(); c.translate(px, py); c.rotate(-a);   // карта отражена по X: экранный угол = -yaw
    c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(0, -6); c.lineTo(4, 5); c.lineTo(-4, 5); c.closePath(); c.fill();
    c.restore();
  }
}
