import * as THREE from 'three';
import { ENEMIES, FORTRESS_RADIUS } from '../config';
import type { EnemyDef, EnemyKind } from '../config';
import { pointAlong } from '../util/math';
import type { Pt } from '../util/math';
import { LANES } from '../world/worldData';
import type { LaneId } from '../world/worldData';
import type { Game } from './game';
import type { Tower } from './towers';

const mat = (c: number, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
const M = {
  goblin: mat(0x6fa83a), goblinCloth: mat(0x5a3d26), orc: mat(0x587a45), orcArmor: mat(0x3b3f46, 0.5),
  ogre: mat(0x9a8260), ogreCloth: mat(0x6b4a2c), bone: mat(0xd9d2bd), wood: mat(0x6b4a2c), steel: mat(0x8e9199, 0.4),
  horn: mat(0xe8e1c8), eye: new THREE.MeshBasicMaterial({ color: 0xff3b1f }),
};
const part = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
  const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; return o;
};

interface Rig { group: THREE.Group; legL: THREE.Group; legR: THREE.Group; armL: THREE.Group; armR: THREE.Group }

function humanoid(kind: EnemyKind): Rig {
  const g = new THREE.Group();
  const legL = new THREE.Group(), legR = new THREE.Group(), armL = new THREE.Group(), armR = new THREE.Group();
  const skin = kind === 'goblin' ? M.goblin : kind === 'orc' ? M.orc : M.ogre;
  const cloth = kind === 'goblin' ? M.goblinCloth : kind === 'orc' ? M.orcArmor : M.ogreCloth;
  const fat = kind === 'brute' ? 1.35 : 1;
  for (const [leg, x] of [[legL, -0.2], [legR, 0.2]] as [THREE.Group, number][]) {
    leg.position.set(x * fat, 0.85, 0);
    leg.add(part(new THREE.CapsuleGeometry(0.16 * fat, 0.55, 4, 8), skin, 0, -0.4, 0));
    g.add(leg);
  }
  g.add(part(new THREE.CapsuleGeometry(0.38 * fat, 0.5, 6, 10), cloth, 0, 1.3, 0));
  if (kind === 'brute') g.add(part(new THREE.SphereGeometry(0.62, 10, 8), skin, 0, 1.1, 0.18));
  for (const [arm, x] of [[armL, -0.55], [armR, 0.55]] as [THREE.Group, number][]) {
    arm.position.set(x * fat, 1.6, 0);
    arm.add(part(new THREE.CapsuleGeometry(0.11 * fat, 0.55, 4, 8), skin, 0, -0.34, 0));
    g.add(arm);
  }
  const head = part(new THREE.SphereGeometry(kind === 'goblin' ? 0.3 : 0.26, 10, 8), skin, 0, 1.95, 0.04);
  g.add(head);
  for (const x of [-0.1, 0.1]) g.add(part(new THREE.SphereGeometry(0.045, 6, 6), M.eye, x, 1.98, 0.24));
  if (kind === 'goblin') {
    for (const s of [-1, 1]) { const ear = part(new THREE.ConeGeometry(0.1, 0.45, 5), skin, s * 0.38, 2.0, 0); ear.rotation.z = -s * 1.3; g.add(ear); }
    const dag = part(new THREE.ConeGeometry(0.05, 0.5, 4), M.steel, 0, -0.6, 0.2); dag.rotation.x = Math.PI / 2; armR.add(dag);
  } else if (kind === 'orc') {
    g.add(part(new THREE.SphereGeometry(0.29, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), M.orcArmor, 0, 2.0, 0.02));
    for (const s of [-1, 1]) { const h = part(new THREE.ConeGeometry(0.07, 0.4, 5), M.horn, s * 0.3, 2.2, 0); h.rotation.z = -s * 0.7; g.add(h); }
    const axe = new THREE.Group();
    axe.add(part(new THREE.CylinderGeometry(0.04, 0.04, 1.3, 6), M.wood, 0, 0.1, 0));
    axe.add(part(new THREE.BoxGeometry(0.1, 0.4, 0.5), M.steel, 0, 0.7, 0.2));
    axe.position.set(0, -0.6, 0.1); axe.rotation.x = 1.2; armR.add(axe);
    g.add(part(new THREE.SphereGeometry(0.2, 8, 6), M.orcArmor, -0.62, 1.62, 0), part(new THREE.SphereGeometry(0.2, 8, 6), M.orcArmor, 0.62, 1.62, 0));
  } else {
    const club = new THREE.Group();
    club.add(part(new THREE.CylinderGeometry(0.28, 0.08, 1.8, 8), M.wood, 0, 0.5, 0));
    club.position.set(0, -0.5, 0.2); club.rotation.x = 1.0; armR.add(club);
    for (const s of [-1, 1]) { const t = part(new THREE.ConeGeometry(0.06, 0.25, 5), M.bone, s * 0.14, 1.75, 0.2); t.rotation.x = Math.PI; g.add(t); }
  }
  g.add(armL, armR);
  return { group: g, legL, legR, armL, armR };
}

function ramModel(): Rig {
  const g = new THREE.Group();
  const frame = new THREE.Group();
  frame.add(part(new THREE.BoxGeometry(2.6, 0.3, 5.2), M.wood, 0, 1.0, 0));
  for (const x of [-1.1, 1.1]) for (const z of [-1.8, 1.8]) {
    const w = part(new THREE.CylinderGeometry(0.6, 0.6, 0.3, 10), M.wood, x, 0.6, z); w.rotation.z = Math.PI / 2; frame.add(w);
  }
  const roof = part(new THREE.ConeGeometry(2.4, 1.6, 4), M.ogreCloth, 0, 3.0, 0); roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, 1.9);
  frame.add(roof);
  for (const x of [-1.2, 1.2]) for (const z of [-2.2, 2.2]) frame.add(part(new THREE.CylinderGeometry(0.1, 0.1, 2.0, 6), M.wood, x, 2.0, z));
  const log = part(new THREE.CylinderGeometry(0.4, 0.4, 5.4, 10), M.wood, 0, 1.9, 0.6); log.rotation.x = Math.PI / 2; frame.add(log);
  const head = part(new THREE.ConeGeometry(0.5, 0.9, 8), M.steel, 0, 1.9, 3.5); head.rotation.x = Math.PI / 2; frame.add(head);
  g.add(frame);
  const dummy = new THREE.Group();
  return { group: g, legL: dummy, legR: new THREE.Group(), armL: new THREE.Group(), armR: new THREE.Group() };
}

export class Enemy {
  readonly group: THREE.Group;
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  hp: number;
  alive = true;
  slowT = 0;
  private rig: Rig;
  private wp = 1;
  private offset: number;
  private atkCd = 0;
  private phase = Math.random() * 6;
  private target: { kind: 'tower' | 'player' | 'fortress'; tower?: Tower } | null = null;
  private retarget = 0;
  private bar: THREE.Sprite | null = null;
  private barBg: THREE.Sprite | null = null;
  private kb = new THREE.Vector3();
  private yaw = 0;
  readonly lane: Pt[];

  constructor(readonly kind: EnemyKind, readonly laneId: LaneId, game: Game) {
    this.def = ENEMIES[kind];
    this.hp = this.def.hp;
    this.rig = kind === 'ram' ? ramModel() : humanoid(kind);
    this.group = this.rig.group;
    this.group.scale.setScalar(this.def.scale);
    this.lane = LANES[laneId];
    this.offset = (Math.random() - 0.5) * 8;
    this.pos.set(this.lane[0][0] + this.offset, 0, this.lane[0][1]);
    this.pos.y = game.hf.ground(this.pos.x, this.pos.z);
    this.group.position.copy(this.pos);
    game.scene.add(this.group);
  }
  readonly def: EnemyDef;

  knock(x: number, z: number): void { this.kb.set(x, 0, z); }

  hurt(d: number, game: Game, slow = 0): void {
    if (!this.alive) return;
    this.hp -= d;
    if (slow > 0) this.slowT = 2.5;
    game.fx.emit(this.pos.clone().setY(this.pos.y + 1.2 * this.def.scale), 4, 0xffb060, 3, 0.35);
    if (this.hp < this.def.hp && !this.bar) this.makeBar(game);
    if (this.hp <= 0) this.die(game);
  }

  private makeBar(game: Game): void {
    this.barBg = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x220000, depthTest: false }));
    this.bar = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xd63a2a, depthTest: false }));
    for (const s of [this.barBg, this.bar]) { s.center.set(0, 0.5); s.renderOrder = 10; game.scene.add(s); }
  }

  private die(game: Game): void {
    this.alive = false;
    game.res.gold += this.def.reward;
    game.hud.pulse('gold');
    game.fx.emit(this.pos.clone().setY(this.pos.y + 1), 14, 0xffd34a, 5, 0.8);
    game.fx.emit(this.pos.clone().setY(this.pos.y + 1), 8, 0x802010, 3, 0.6);
    game.scene.remove(this.group);
    if (this.bar && this.barBg) { game.scene.remove(this.bar, this.barBg); }
    game.stats.kills++;
  }

  remove(game: Game): void {
    game.scene.remove(this.group);
    if (this.bar && this.barBg) game.scene.remove(this.bar, this.barBg);
  }

  private pickTarget(game: Game): void {
    const d = this.def;
    this.target = null;
    const f = game.fortress;
    const fd = Math.hypot(this.pos.x - f.pos.x, this.pos.z - f.pos.z);
    if (fd < FORTRESS_RADIUS + 5) { this.target = { kind: 'fortress' }; return; }
    if (d.fortressOnly) return;
    let best = d.aggro;
    for (const t of game.towers.towers) {
      const td = Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z);
      if (td < best) { best = td; this.target = { kind: 'tower', tower: t }; }
    }
    if (d.targetsPlayer && game.player.dead <= 0) {
      const pd = Math.hypot(game.player.pos.x - this.pos.x, game.player.pos.z - this.pos.z);
      if (pd < Math.min(best, d.aggro * 0.8)) this.target = { kind: 'player' };
    }
  }

  update(dt: number, game: Game): void {
    if (!this.alive) return;
    this.retarget -= dt;
    if (this.retarget <= 0) { this.retarget = 0.35; this.pickTarget(game); }
    if (this.slowT > 0) this.slowT -= dt;
    this.atkCd -= dt;

    let tx: number, tz: number, reach = 0.8;
    const tgt = this.target;
    let attack = false;
    if (tgt && tgt.kind === 'tower' && tgt.tower && tgt.tower.hp > 0) {
      tx = tgt.tower.pos.x; tz = tgt.tower.pos.z; reach = 3.6 + this.def.scale;
    } else if (tgt && tgt.kind === 'player') {
      tx = game.player.pos.x; tz = game.player.pos.z; reach = 2 + this.def.scale;
    } else if (tgt && tgt.kind === 'fortress') {
      tx = game.fortress.pos.x; tz = game.fortress.pos.z; reach = FORTRESS_RADIUS + 3;
    } else {
      // по маршруту
      const w = this.lane[Math.min(this.wp, this.lane.length - 1)];
      tx = w[0]; tz = w[1];
      if (Math.hypot(tx - this.pos.x, tz - this.pos.z) < 5 && this.wp < this.lane.length - 1) this.wp++;
      reach = 0.5;
    }
    const dx = tx - this.pos.x, dz = tz - this.pos.z;
    const dist = Math.hypot(dx, dz);
    const hasTarget = !!(tgt && ((tgt.kind === 'tower' && tgt.tower && tgt.tower.hp > 0) || tgt.kind !== 'tower'));
    if (hasTarget && dist <= reach) attack = true;

    const speed = this.def.speed * (this.slowT > 0 ? 0.55 : 1);
    this.vel.set(0, 0, 0);
    if (!attack && dist > 0.5) {
      this.vel.set((dx / dist) * speed, 0, (dz / dist) * speed);
      this.yaw = Math.atan2(dx, dz);
    } else if (attack) {
      this.yaw = Math.atan2(dx, dz);
    }
    this.pos.x += (this.vel.x + this.kb.x) * dt;
    this.pos.z += (this.vel.z + this.kb.z) * dt;
    this.kb.multiplyScalar(Math.max(0, 1 - dt * 6));
    const gy = game.hf.ground(this.pos.x, this.pos.z);
    this.pos.y += (gy - this.pos.y) * Math.min(1, dt * 12);

    if (attack && this.atkCd <= 0) {
      this.atkCd = this.def.attackCd;
      this.rig.armR.userData.swing = 0.3;
      if (tgt!.kind === 'tower' && tgt!.tower) tgt!.tower.hurt(this.def.damage, game);
      else if (tgt!.kind === 'player') game.player.hurt(this.def.damage);
      else game.hurtFortress(this.def.damage);
      game.fx.emit(new THREE.Vector3(tx, this.pos.y + 2, tz), 3, 0xcfc4a8, 3, 0.4);
    }

    // анимация
    this.group.position.copy(this.pos);
    let diff = this.yaw - this.group.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.group.rotation.y += diff * Math.min(1, dt * 10);
    if (this.kind === 'ram') {
      this.group.rotation.z = Math.sin((this.phase += dt * speed * 1.4)) * 0.015;
    } else {
      this.phase += dt * speed * 1.5;
      const sw = this.vel.lengthSq() > 0.01 ? Math.sin(this.phase) * 0.8 : 0;
      this.rig.legL.rotation.x = sw; this.rig.legR.rotation.x = -sw;
      this.rig.armL.rotation.x = -sw * 0.7;
      const s = (this.rig.armR.userData.swing as number | undefined) ?? 0;
      if (s > 0) { this.rig.armR.userData.swing = s - dt; this.rig.armR.rotation.x = -2.2 + (1 - s / 0.3) * 2.8; }
      else this.rig.armR.rotation.x = sw * 0.7;
    }
    if (this.bar && this.barBg) {
      const w = 1.8 * this.def.scale, y = this.pos.y + 2.6 * this.def.scale + (this.kind === 'ram' ? 2 : 0);
      this.barBg.position.set(this.pos.x, y, this.pos.z); this.barBg.scale.set(w, 0.22, 1);
      this.bar.position.set(this.pos.x, y, this.pos.z); this.bar.scale.set(w * Math.max(0, this.hp / this.def.hp), 0.16, 1);
      // центры по левому краю → сдвигаем влево на половину ширины (в плоскости экрана)
      const cam = game.camera;
      const rx = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).multiplyScalar(-w / 2);
      this.barBg.position.add(rx); this.bar.position.add(rx);
    }
  }
}

export class EnemyManager {
  readonly list: Enemy[] = [];
  constructor(private game: Game) {}
  spawn(kind: EnemyKind, lane: LaneId): void { this.list.push(new Enemy(kind, lane, this.game)); }
  update(dt: number): void {
    for (const e of this.list) e.update(dt, this.game);
    for (let i = this.list.length - 1; i >= 0; i--) if (!this.list[i].alive) this.list.splice(i, 1);
  }
  clear(): void { for (const e of this.list) e.remove(this.game); this.list.length = 0; }
  get count(): number { return this.list.length; }
  nearestTo(x: number, z: number, r: number): Enemy | null {
    let best: Enemy | null = null, bd = r;
    for (const e of this.list) { const d = Math.hypot(e.pos.x - x, e.pos.z - z); if (d < bd) { bd = d; best = e; } }
    return best;
  }
  pointAlongLane(id: LaneId, s: number): Pt { const p = pointAlong(LANES[id], s); return [p[0], p[1]]; }
}
