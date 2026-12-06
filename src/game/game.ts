import * as THREE from 'three';
import { CHUNK, FORTRESS_RADIUS, REGION, SEED, START_RES, TOWERS, TOWER_ORDER, VIEW_DIST, WORLD } from '../config';
import type { Cost } from '../config';
import { createAssets } from '../world/assets';
import type { Assets } from '../world/assets';
import { ChunkManager } from '../world/chunkManager';
import { Heightfield } from '../world/heightfield';
import { Sky } from '../world/sky';
import { Fortress, Village, buildBridge, buildSpawnMarkers } from '../world/structures';
import { REGIONS } from '../world/worldData';
import { Effects } from './effects';
import { EnemyManager } from './enemies';
import { Hud } from './hud';
import { Input } from './input';
import { Minimap } from './minimap';
import { Player } from './player';
import { Projectiles } from './projectiles';
import { ResourceManager, NODE_INFO } from './resources';
import { TowerManager } from './towers';
import type { Tower } from './towers';
import { WaveDirector } from './waves';

export type GameState = 'loading' | 'menu' | 'playing' | 'won' | 'lost';

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly input: Input;
  readonly hf = new Heightfield(SEED);
  readonly assets: Assets;
  readonly sky: Sky;
  readonly fx: Effects;
  readonly hud: Hud;
  readonly minimap: Minimap;
  readonly chunks: ChunkManager;
  readonly resources: ResourceManager;
  readonly fortress: Fortress;
  readonly village: Village;
  readonly player: Player;
  readonly enemies: EnemyManager;
  readonly towers: TowerManager;
  readonly projectiles: Projectiles;
  readonly waves: WaveDirector;
  readonly structures = new THREE.Group();

  res: Cost = { ...START_RES };
  stats = { kills: 0 };
  state: GameState = 'loading';
  time = 0;
  selected = 0;
  private discovered = new Set<number>();
  private discTimer = 0;
  private hudTimer = 0;
  private harvestT = 0;
  private incomeT = 0;
  private lastRegion = -1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.3, VIEW_DIST + 100);
    this.input = new Input(canvas);
    this.assets = createAssets();
    this.sky = new Sky(this.scene);
    this.fx = new Effects(this.scene);
    this.hud = new Hud();
    this.minimap = new Minimap(this, this.hf);
    this.resources = new ResourceManager(this);
    this.chunks = new ChunkManager(this);

    this.fortress = new Fortress(this.hf, this.assets);
    this.village = new Village(this.hf, this.assets);
    const bridge = buildBridge(this.hf, this.assets);
    this.structures.add(this.fortress.group, this.village.group, bridge.group, buildSpawnMarkers(this.hf, this.assets));
    this.scene.add(this.structures);

    this.towers = new TowerManager(this);
    this.enemies = new EnemyManager(this);
    this.projectiles = new Projectiles(this);
    this.waves = new WaveDirector(this);
    this.player = new Player(this);
    this.player.respawn();

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  /** Предзагрузка рельефа вокруг старта. */
  async init(onProgress: (p: number) => void): Promise<void> {
    const px = this.player.pos.x, pz = this.player.pos.z;
    const total = Math.max(1, this.chunks.missing(px, pz, 560));
    while (this.chunks.missing(px, pz, 560) > 0) {
      this.chunks.update(px, pz, 25, 0.05);
      onProgress(1 - this.chunks.missing(px, pz, 560) / total);
      await new Promise((r) => requestAnimationFrame(r));
    }
    this.markDiscovered(2, 1, true);
    this.player.updateCamera(0, this.camera);
    this.state = 'menu';
  }

  startPlaying(): void {
    this.state = 'playing';
    this.input.enabled = true;
    this.hud.toast('Защитите крепость! Стройте башни на синих метках.', 5);
  }

  pay(cost: Cost): boolean {
    if (this.res.gold < cost.gold || this.res.wood < cost.wood || this.res.stone < cost.stone) {
      this.hud.toast('Не хватает ресурсов');
      return false;
    }
    this.res.gold -= cost.gold; this.res.wood -= cost.wood; this.res.stone -= cost.stone;
    return true;
  }

  private canPay(c: Cost): boolean { return this.res.gold >= c.gold && this.res.wood >= c.wood && this.res.stone >= c.stone; }

  hurtFortress(d: number): void {
    if (this.state !== 'playing') return;
    this.fortress.hp -= d;
    if (this.fortress.hp <= 0) { this.fortress.hp = 0; this.finish(false); }
  }

  win(): void { this.finish(true); }

  private finish(won: boolean): void {
    this.state = won ? 'won' : 'lost';
    document.exitPointerLock?.();
    const el = document.getElementById('end')!;
    el.classList.remove('hidden');
    document.getElementById('end-title')!.textContent = won ? 'Победа!' : 'Крепость пала';
    document.getElementById('end-text')!.textContent = won
      ? `Вы отразили все волны. Побеждено врагов: ${this.stats.kills}.`
      : `Вы продержались до волны ${this.waves.wave}. Побеждено врагов: ${this.stats.kills}.`;
  }

  private markDiscovered(rx: number, ry: number, silent = false): void {
    const id = ry * 5 + rx;
    if (rx < 0 || ry < 0 || rx > 4 || ry > 4 || this.discovered.has(id)) return;
    this.discovered.add(id);
    this.minimap.reveal(rx, ry);
    if (!silent) {
      this.res.gold += 100;
      this.hud.pulse('gold');
      this.hud.toast(`Открыта территория: ${REGIONS[id].name}  (+100 золота)`, 4.5);
    }
  }

  private updateDiscovery(): void {
    const p = this.player.pos;
    const cx = Math.floor(p.x / REGION), cy = Math.floor(p.z / REGION);
    for (let x = cx - 1; x <= cx + 1; x++) {
      for (let y = cy - 1; y <= cy + 1; y++) {
        if (x < 0 || y < 0 || x > 4 || y > 4) continue;
        const dx = Math.max(x * REGION - p.x, 0, p.x - (x + 1) * REGION), dz = Math.max(y * REGION - p.z, 0, p.z - (y + 1) * REGION);
        if (Math.hypot(dx, dz) < 140) this.markDiscovered(x, y);
      }
    }
    const here = Math.min(4, Math.max(0, cy)) * 5 + Math.min(4, Math.max(0, cx));
    if (here !== this.lastRegion) { this.lastRegion = here; this.hud.setRegion(REGIONS[here].name); }
  }

  private interactions(dt: number): void {
    const inp = this.input, pl = this.player;
    const node = this.resources.nearest(pl.pos, 5);
    const slot = this.towers.nearestSlot(pl.pos, 14);
    let tower: Tower | null = null;
    let bd = 12;
    for (const t of this.towers.towers) { const d = Math.hypot(t.pos.x - pl.pos.x, t.pos.z - pl.pos.z); if (d < bd) { bd = d; tower = t; } }
    const fd = Math.hypot(pl.pos.x - this.fortress.pos.x, pl.pos.z - this.fortress.pos.z);

    // выбор башни 1–4
    TOWER_ORDER.forEach((k, i) => {
      if (!inp.pressed(`Digit${i + 1}`)) return;
      this.selected = i;
      if (slot && !slot.tower) this.towers.build(k, slot);
      else this.hud.toast('Подойдите к свободной синей метке, чтобы построить башню');
    });
    if (inp.pressed('KeyN')) this.waves.callEarly();
    if (inp.pressed('KeyM')) document.getElementById('minimap')!.classList.toggle('big');

    if (inp.pressed('KeyU')) {
      if (!tower) this.hud.toast('Рядом нет башни');
      else if (tower.level >= 3) this.hud.toast('Максимальный уровень');
      else if (this.pay(tower.upgradeCost())) { tower.upgrade(); this.fx.emit(tower.pos.clone().setY(tower.pos.y + 6), 20, 0xffd34a, 6, 0.9); this.hud.toast(`${tower.def.name}: уровень ${tower.level}`); }
    }
    if (inp.pressed('KeyR')) {
      if (tower && tower.hp < tower.maxHp) { if (this.pay(tower.repairCost())) { tower.hp = tower.maxHp; this.fx.emit(tower.pos.clone().setY(tower.pos.y + 4), 14, 0x7cff9a, 4, 0.8); } }
      else if (fd < FORTRESS_RADIUS + 20 && this.fortress.hp < this.fortress.maxHp) {
        const missing = this.fortress.maxHp - this.fortress.hp;
        if (this.pay({ gold: 0, wood: Math.ceil(missing / 8), stone: Math.ceil(missing / 6) })) { this.fortress.hp = this.fortress.maxHp; this.hud.toast('Крепость отремонтирована'); }
      } else this.hud.toast('Нечего ремонтировать рядом');
    }

    // добыча (удерживать E)
    if (inp.down('KeyE') && node && pl.dead <= 0) {
      pl.harvesting = true;
      this.harvestT += dt;
      if (this.harvestT >= 1) {
        this.harvestT = 0;
        const got = this.resources.harvest(node);
        const key = node.kind === 'wood' ? 'wood' : node.kind === 'stone' ? 'stone' : 'gold';
        this.res[key] += got;
        this.hud.pulse(key);
        this.fx.emit(node.pos.clone().setY(node.pos.y + 1.5), 8, key === 'gold' ? 0xffd34a : key === 'wood' ? 0xb98a52 : 0xcfcfcf, 4, 0.6);
      }
    } else { pl.harvesting = false; this.harvestT = 0; }

    // подсказка
    let html = '';
    if (node) html = `<b>[E]</b> удерживать — ${NODE_INFO[node.kind].name} (${node.amount})`;
    else if (slot && !slot.tower) html = `<b>[1–4]</b> построить башню`;
    else if (tower) {
      const up = tower.level < 3 ? tower.upgradeCost() : null;
      html = `${tower.def.name} ур.${tower.level} • ` + (up ? `<b>[U]</b> улучшить (${up.gold}з ${up.wood}д ${up.stone}к)` : 'макс. уровень') + (tower.hp < tower.maxHp ? ` • <b>[R]</b> починить` : '');
    } else if (fd < FORTRESS_RADIUS + 20 && this.fortress.hp < this.fortress.maxHp) html = `<b>[R]</b> отремонтировать крепость`;
    this.hud.setPrompt(html);
  }

  update(dt: number): void {
    this.time += dt;
    const p = this.player;

    if (this.state === 'playing') {
      p.update(dt);
      this.waves.update(dt);
      this.enemies.update(dt);
      this.towers.update(dt, this.time);
      this.projectiles.update(dt);
      this.resources.update(dt, this.time);
      this.interactions(dt);
      this.incomeT += dt;
      if (this.incomeT >= 1) { this.incomeT = 0; this.res.gold += 1; }
      this.discTimer -= dt;
      if (this.discTimer <= 0) { this.discTimer = 0.5; this.updateDiscovery(); }
    } else {
      // меню / конец: мир живёт, камера медленно вращается
      this.enemies.update(dt);
      this.towers.update(dt, this.time);
      this.projectiles.update(dt);
      if (this.state === 'menu') p.camYaw += dt * 0.05;
    }

    this.chunks.update(p.pos.x, p.pos.z, 6, dt);
    this.fx.update(dt);
    this.fortress.update(this.time);
    this.village.update(this.time);
    p.updateCamera(dt, this.camera);
    this.camera.updateMatrixWorld();
    this.sky.follow(this.camera.position, p.pos);
    // постройки показываем только вблизи (за пределами подгрузки рельефа они «висели» бы в воздухе)
    this.structures.visible = Math.hypot(p.pos.x - this.fortress.pos.x, p.pos.z - this.fortress.pos.z) < 1250;

    this.hudTimer -= dt;
    if (this.hudTimer <= 0 && this.state !== 'loading') {
      this.hudTimer = 0.1;
      this.hud.update({
        res: this.res, wave: this.waves.wave, phase: this.waves.phase, timer: this.waves.timer, duration: this.waves.duration,
        enemies: this.enemies.count, canCall: this.waves.canCallEarly, fortHp: this.fortress.hp, fortMax: this.fortress.maxHp,
        hp: p.hp, hpMax: p.maxHp, towers: this.towers.towers.length, discovered: this.discovered.size,
        harvest: p.harvesting ? this.harvestT : 0,
        affordable: TOWER_ORDER.map((k) => this.canPay(TOWERS[k].cost)), selected: this.selected,
      });
    }
    this.minimap.draw();
    this.renderer.render(this.scene, this.camera);
    this.input.endFrame();
  }
}
void CHUNK; void WORLD;
