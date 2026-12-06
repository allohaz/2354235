import * as THREE from 'three';
import { TOWERS, TOWER_ORDER } from '../config';
import type { Cost, TowerDef, TowerKind } from '../config';
import { polylineLength, pointAlong } from '../util/math';
import { FORTRESS_POS, LANES } from '../world/worldData';
import type { Enemy } from './enemies';
import type { Game } from './game';

const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8a867f, roughness: 0.95 });
const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2c, roughness: 0.9 });
const roofMat = new THREE.MeshStandardMaterial({ color: 0xa24d34, roughness: 0.85 });
const metalMat = new THREE.MeshStandardMaterial({ color: 0x4a4d54, roughness: 0.4, metalness: 0.7 });
const goldMat = new THREE.MeshStandardMaterial({ color: 0xe0b84a, roughness: 0.35, metalness: 0.7 });
const crystalMat = new THREE.MeshStandardMaterial({ color: 0x66b6ff, emissive: 0x2a78ff, emissiveIntensity: 1.6, roughness: 0.2 });

function mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o;
}

export class Slot {
  tower: Tower | null = null;
  readonly ring: THREE.Mesh;
  readonly pad: THREE.Mesh;
  constructor(readonly pos: THREE.Vector3) {
    this.pad = mesh(new THREE.CylinderGeometry(3.4, 3.8, 1.6, 14), stoneMat, pos.x, pos.y - 0.9, pos.z);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.2, 28), new THREE.MeshBasicMaterial({ color: 0x5cd0ff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.set(pos.x, pos.y + 0.08, pos.z);
  }
}

export class Tower {
  readonly group = new THREE.Group();
  readonly head = new THREE.Group();
  readonly def: TowerDef;
  level = 1;
  hp: number;
  maxHp: number;
  cd = 0;
  private bar = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x4fd163, depthTest: false }));
  private barBg = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x102010, depthTest: false }));
  private bands: THREE.Mesh[] = [];

  constructor(readonly kind: TowerKind, readonly slot: Slot) {
    this.def = TOWERS[kind];
    this.pos = slot.pos;
    this.maxHp = this.hp = this.def.hp;
    const g = this.group;
    g.position.copy(slot.pos);
    g.add(mesh(new THREE.CylinderGeometry(2.4, 2.9, 6, 12), stoneMat, 0, 0, 0));
    g.add(mesh(new THREE.CylinderGeometry(3.1, 3.1, 0.7, 12), stoneMat, 0, 6, 0));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      g.add(mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), stoneMat, Math.cos(a) * 2.9, 6.9, Math.sin(a) * 2.9));
    }
    this.head.position.set(0, 6.7, 0);
    g.add(this.head);
    if (kind === 'arrow') {
      this.head.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 3.6, 6), woodMat, 0, 1.8, 0));
      this.head.add(mesh(new THREE.ConeGeometry(2.6, 2.2, 8), roofMat, 0, 4.3, 0));
      for (const a of [0, 1.57, 3.14, 4.71]) this.head.add(mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.8, 5), woodMat, Math.cos(a) * 2.1, 1.4, Math.sin(a) * 2.1));
      const bow = mesh(new THREE.TorusGeometry(0.8, 0.07, 5, 12, Math.PI), woodMat, 0, 1.2, 2.4); bow.rotation.z = Math.PI / 2; this.head.add(bow);
    } else if (kind === 'mage') {
      this.head.add(mesh(new THREE.CylinderGeometry(1.2, 2.0, 2.6, 8), stoneMat, 0, 1.3, 0));
      const cr = mesh(new THREE.OctahedronGeometry(1.1, 0), crystalMat, 0, 4.2, 0); cr.userData.spin = true; cr.scale.y = 1.6; this.head.add(cr);
      for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; const p = mesh(new THREE.ConeGeometry(0.28, 2.2, 5), goldMat, Math.cos(a) * 1.6, 3.4, Math.sin(a) * 1.6); this.head.add(p); }
    } else if (kind === 'cannon') {
      this.head.add(mesh(new THREE.CylinderGeometry(1.8, 2.0, 1.2, 10), woodMat, 0, 0.6, 0));
      const barrel = mesh(new THREE.CylinderGeometry(0.7, 0.95, 4.0, 10), metalMat, 0, 2.0, 1.3); barrel.rotation.x = Math.PI / 2 - 0.35; this.head.add(barrel);
      for (const s of [-1, 1]) { const w = mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.3, 10), woodMat, s * 1.3, 1.0, 0); w.rotation.z = Math.PI / 2; this.head.add(w); }
    } else {
      this.head.add(mesh(new THREE.BoxGeometry(2.6, 0.5, 3.2), woodMat, 0, 0.25, 0));
      this.head.add(mesh(new THREE.BoxGeometry(0.3, 0.3, 4.2), woodMat, 0, 1.0, 1.0));
      const arm = mesh(new THREE.TorusGeometry(2.2, 0.14, 5, 14, Math.PI), woodMat, 0, 1.2, 2.2); arm.rotation.z = Math.PI / 2; this.head.add(arm);
      const tip = mesh(new THREE.ConeGeometry(0.2, 1.6, 5), metalMat, 0, 1.2, 3.0);
      tip.rotation.x = Math.PI / 2;
      this.head.add(tip);
    }
    for (const s of [this.bar, this.barBg]) { s.center.set(0, 0.5); s.renderOrder = 10; s.visible = false; }
  }
  readonly pos: THREE.Vector3;

  addToScene(scene: THREE.Scene): void { scene.add(this.group, this.bar, this.barBg); }
  removeFrom(scene: THREE.Scene): void { scene.remove(this.group, this.bar, this.barBg); }

  get dps(): number { return this.damage / this.def.cooldown; }
  get damage(): number { return this.def.damage * Math.pow(1.45, this.level - 1); }
  get range(): number { return this.def.range * (1 + 0.08 * (this.level - 1)); }

  upgradeCost(): Cost {
    const k = 0.6 * this.level;
    const c = this.def.cost;
    return { gold: Math.round(c.gold * k), wood: Math.round(c.wood * k), stone: Math.round(c.stone * k) };
  }
  repairCost(): Cost { return { gold: 0, wood: Math.ceil((this.maxHp - this.hp) / 12), stone: Math.ceil((this.maxHp - this.hp) / 30) }; }

  upgrade(): void {
    this.level++;
    const old = this.maxHp;
    this.maxHp = Math.round(this.def.hp * (1 + 0.3 * (this.level - 1)));
    this.hp += this.maxHp - old;
    const band = mesh(new THREE.TorusGeometry(2.8, 0.14, 6, 18), goldMat, 0, 1.2 + this.level * 1.1, 0);
    band.rotation.x = Math.PI / 2; this.group.add(band); this.bands.push(band);
  }

  hurt(d: number, game: Game): void {
    if (this.hp <= 0) return;
    this.hp -= d;
    game.fx.emit(this.pos.clone().setY(this.pos.y + 4), 6, 0xcfc4a8, 4, 0.5);
    if (this.hp <= 0) game.towers.destroy(this);
  }

  update(dt: number, game: Game, t: number): void {
    this.cd -= dt;
    for (const c of this.head.children) if (c.userData.spin) { c.rotation.y = t * 1.5; c.position.y = 4.2 + Math.sin(t * 2) * 0.2; }
    let target: Enemy | null = null;
    let score = -Infinity;
    const r = this.range;
    for (const e of game.enemies.list) {
      const d = Math.hypot(e.pos.x - this.pos.x, e.pos.z - this.pos.z);
      if (d > r) continue;
      const s = this.kind === 'ballista' ? e.hp : -d;
      if (s > score) { score = s; target = e; }
    }
    if (target) {
      const yaw = Math.atan2(target.pos.x - this.pos.x, target.pos.z - this.pos.z);
      this.head.rotation.y = yaw;
      if (this.cd <= 0) {
        this.cd = this.def.cooldown;
        const from = new THREE.Vector3(this.pos.x, this.pos.y + 8.5, this.pos.z);
        game.projectiles.fire(this, from, target);
      }
    }
    // полоска прочности
    const hurt = this.hp < this.maxHp;
    this.bar.visible = this.barBg.visible = hurt;
    if (hurt) {
      const w = 5, y = this.pos.y + 12;
      const rx = new THREE.Vector3().setFromMatrixColumn(game.camera.matrixWorld, 0).multiplyScalar(-w / 2);
      this.barBg.position.set(this.pos.x, y, this.pos.z).add(rx); this.barBg.scale.set(w, 0.5, 1);
      this.bar.position.set(this.pos.x, y, this.pos.z).add(rx); this.bar.scale.set(w * Math.max(0, this.hp / this.maxHp), 0.36, 1);
    }
  }
}

export class TowerManager {
  readonly slots: Slot[] = [];
  readonly towers: Tower[] = [];
  constructor(private game: Game) {
    const hf = game.hf;
    const tryAdd = (x: number, z: number): boolean => {
      if (hf.slope(x, z) > 0.5 || hf.inWater(x, z) || hf.roadProx(x, z) > 0.3) return false;
      if (this.slots.some((s) => Math.hypot(s.pos.x - x, s.pos.z - z) < 14)) return false;
      this.slots.push(new Slot(new THREE.Vector3(x, hf.ground(x, z), z)));
      return true;
    };
    for (const id of ['N', 'E', 'S', 'W'] as const) {
      const pts = LANES[id];
      const total = polylineLength(pts);
      let k = 0;
      for (let s = 110; s < Math.min(total - 40, 760); s += 105, k++) {
        const [x, z, dx, dz] = pointAlong(pts, total - s);
        const side = k % 2 === 0 ? 1 : -1;
        if (!tryAdd(x - dz * side * 15, z + dx * side * 15)) tryAdd(x + dz * side * 15, z - dx * side * 15);
      }
    }
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      tryAdd(FORTRESS_POS[0] + Math.sin(a) * 52, FORTRESS_POS[1] + Math.cos(a) * 52);
    }
    for (const s of this.slots) game.scene.add(s.pad, s.ring);
  }

  nearestSlot(p: THREE.Vector3, r: number): Slot | null {
    let best: Slot | null = null, bd = r;
    for (const s of this.slots) { const d = Math.hypot(s.pos.x - p.x, s.pos.z - p.z); if (d < bd) { bd = d; best = s; } }
    return best;
  }

  build(kind: TowerKind, slot: Slot): boolean {
    if (slot.tower) return false;
    if (!this.game.pay(TOWERS[kind].cost)) return false;
    const t = new Tower(kind, slot);
    t.addToScene(this.game.scene);
    slot.tower = t; slot.ring.visible = false;
    this.towers.push(t);
    this.game.fx.emit(slot.pos.clone().setY(slot.pos.y + 2), 18, 0xd8cfae, 5, 0.8);
    return true;
  }

  destroy(t: Tower): void {
    t.removeFrom(this.game.scene);
    t.slot.tower = null; t.slot.ring.visible = true;
    const i = this.towers.indexOf(t);
    if (i >= 0) this.towers.splice(i, 1);
    this.game.fx.emit(t.pos.clone().setY(t.pos.y + 3), 30, 0x9a948a, 8, 1.1);
    this.game.hud.toast(`${t.def.name} разрушена!`);
  }

  update(dt: number, t: number): void {
    for (const tw of this.towers) tw.update(dt, this.game, t);
    const pulse = 0.55 + Math.sin(t * 3) * 0.25;
    for (const s of this.slots) if (s.ring.visible) (s.ring.material as THREE.MeshBasicMaterial).opacity = pulse;
  }

  get order(): TowerKind[] { return TOWER_ORDER; }
}
