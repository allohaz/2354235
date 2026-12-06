import * as THREE from 'three';
import { WORLD } from '../config';
import { clamp } from '../util/math';
import type { Game } from './game';

const STEEL = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.4, metalness: 0.6 });
const BLUE = new THREE.MeshStandardMaterial({ color: 0x244a9c, roughness: 0.8 });
const BLUE_CAPE = new THREE.MeshStandardMaterial({ color: 0x1f3f8a, roughness: 0.9, side: THREE.DoubleSide });
const SKIN = new THREE.MeshStandardMaterial({ color: 0xd9a77e, roughness: 0.8 });
const GOLD = new THREE.MeshStandardMaterial({ color: 0xe0b84a, roughness: 0.35, metalness: 0.7 });
const LEATHER = new THREE.MeshStandardMaterial({ color: 0x5a3d26, roughness: 0.9 });

function part(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

export class Player {
  readonly group = new THREE.Group();
  readonly pos = new THREE.Vector3();
  vy = 0;
  face = 0;
  camYaw = 0;
  camPitch = 0.42;
  camDist = 11;
  targetCamDist = 11;
  readonly maxHp = 120;
  hp = 120;
  dead = 0;
  attackCd = 0;
  swing = 0;
  harvesting = false;
  harvestT = 0;
  private walk = 0;
  private onGround = true;
  private legL = new THREE.Group(); private legR = new THREE.Group();
  private armL = new THREE.Group(); private armR = new THREE.Group();
  private cape = new THREE.Mesh();
  private speedNow = 0;

  constructor(private game: Game) {
    const g = this.group;
    // ноги
    for (const [leg, x] of [[this.legL, -0.18], [this.legR, 0.18]] as [THREE.Group, number][]) {
      leg.position.set(x, 0.85, 0);
      leg.add(part(new THREE.CapsuleGeometry(0.15, 0.55, 4, 8), STEEL, 0, -0.4, 0));
      leg.add(part(new THREE.CylinderGeometry(0.17, 0.2, 0.25, 8), LEATHER, 0, -0.78, 0.04));
      g.add(leg);
    }
    // торс, табард, пояс
    g.add(part(new THREE.CylinderGeometry(0.36, 0.3, 0.75, 12), STEEL, 0, 1.25, 0));
    g.add(part(new THREE.CylinderGeometry(0.25, 0.3, 0.7, 12, 1, false, -0.8, 1.6), BLUE, 0, 1.2, 0.2));
    const belt = part(new THREE.TorusGeometry(0.32, 0.05, 6, 16), GOLD, 0, 0.92, 0);
    belt.rotation.x = Math.PI / 2;
    g.add(belt);
    // руки
    for (const [arm, x] of [[this.armL, -0.46], [this.armR, 0.46]] as [THREE.Group, number][]) {
      arm.position.set(x, 1.5, 0);
      arm.add(part(new THREE.SphereGeometry(0.19, 8, 6), STEEL, 0, 0.02, 0));
      arm.add(part(new THREE.CapsuleGeometry(0.1, 0.5, 4, 8), STEEL, 0, -0.32, 0));
      g.add(arm);
    }
    // меч и щит
    const sword = new THREE.Group();
    sword.add(part(new THREE.BoxGeometry(0.07, 0.95, 0.02), STEEL, 0, 0.55, 0));
    sword.add(part(new THREE.BoxGeometry(0.34, 0.06, 0.06), GOLD, 0, 0.08, 0));
    sword.add(part(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 6), LEATHER, 0, -0.06, 0));
    sword.position.set(0, -0.6, 0.12); sword.rotation.x = Math.PI / 2;
    this.armR.add(sword);
    const shield = part(new THREE.CylinderGeometry(0.34, 0.34, 0.07, 14), BLUE, -0.12, -0.35, 0.05);
    shield.rotation.z = Math.PI / 2;
    this.armL.add(shield);
    const boss = part(new THREE.CylinderGeometry(0.1, 0.1, 0.09, 8), GOLD, -0.17, -0.35, 0.05);
    boss.rotation.z = Math.PI / 2;
    this.armL.add(boss);
    // голова: шлем с плюмажем
    g.add(part(new THREE.SphereGeometry(0.22, 12, 10), SKIN, 0, 1.82, 0));
    const helm = part(new THREE.SphereGeometry(0.26, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), STEEL, 0, 1.85, 0);
    g.add(helm);
    g.add(part(new THREE.ConeGeometry(0.07, 0.36, 6), BLUE, 0, 2.2, -0.02));
    // плащ
    this.cape = part(new THREE.PlaneGeometry(0.75, 1.25, 1, 4), BLUE_CAPE, 0, 1.15, -0.34);
    this.cape.rotation.x = 0.12;
    g.add(this.cape);
    game.scene.add(g);
  }

  respawn(): void {
    const f = this.game.fortress;
    this.pos.set(f.pos.x, f.pos.y + 1, f.pos.z + 10);
    this.hp = this.maxHp; this.dead = 0; this.vy = 0;
    this.group.visible = true;
  }

  hurt(d: number): void {
    if (this.dead > 0) return;
    this.hp -= d;
    this.game.fx.emit(this.pos.clone().setY(this.pos.y + 1.4), 6, 0xff5533, 3, 0.5);
    if (this.hp <= 0) {
      this.dead = 6; this.group.visible = false;
      this.game.hud.toast('Вы пали! Возрождение через 6 с');
    }
  }

  update(dt: number): void {
    const inp = this.game.input;
    if (this.dead > 0) {
      this.dead -= dt;
      if (this.dead <= 0) this.respawn();
      return;
    }

    // --- обзор мышью ---
    this.camYaw -= inp.dx * 0.0027;
    this.camPitch = clamp(this.camPitch + inp.dy * 0.0023, 0.05, 1.35);
    if (inp.wheel !== 0) this.targetCamDist = clamp(this.targetCamDist * (1 + Math.sign(inp.wheel) * 0.1), 4, 90);
    this.camDist += (this.targetCamDist - this.camDist) * Math.min(1, dt * 8);

    // --- движение ---
    let mx = 0, mz = 0;
    if (inp.down('KeyW')) mz += 1;
    if (inp.down('KeyS')) mz -= 1;
    if (inp.down('KeyD')) mx += 1;
    if (inp.down('KeyA')) mx -= 1;
    const fx = Math.sin(this.camYaw), fz = Math.cos(this.camYaw);
    const rx = -Math.cos(this.camYaw), rz = Math.sin(this.camYaw);
    let dx = fx * mz + rx * mx, dz = fz * mz + rz * mx;
    const len = Math.hypot(dx, dz);
    const hf = this.game.hf;
    const inWater = hf.inWater(this.pos.x, this.pos.z);
    const speed = (inp.down('ShiftLeft') ? 13 : 8) * (inWater ? 0.55 : 1) * (this.harvesting ? 0.3 : 1);
    this.speedNow = 0;
    if (len > 0.001) {
      dx = (dx / len) * speed * dt; dz = (dz / len) * speed * dt;
      const step = Math.hypot(dx, dz);
      const tryMove = (ax: number, az: number): boolean => {
        const nx = clamp(this.pos.x + ax, 60, WORLD - 60), nz = clamp(this.pos.z + az, 60, WORLD - 60);
        const gh = hf.ground(nx, nz);
        const rise = (gh - this.pos.y) / Math.max(0.001, Math.hypot(ax, az));
        if (this.onGround && rise > 1.15) return false;
        this.pos.x = nx; this.pos.z = nz;
        return true;
      };
      if (tryMove(dx, dz) || tryMove(dx, 0) || tryMove(0, dz)) this.speedNow = step / dt;
      this.face = Math.atan2(dx, dz);
    }
    // прыжок и гравитация
    const gh = hf.ground(this.pos.x, this.pos.z);
    if (inp.pressed('Space') && this.onGround) { this.vy = 9; this.onGround = false; }
    this.vy -= 26 * dt;
    this.pos.y += this.vy * dt;
    if (this.pos.y <= gh) { this.pos.y = gh; this.vy = 0; this.onGround = true; }
    else if (this.pos.y > gh + 0.2) this.onGround = false;

    // --- бой ---
    this.attackCd -= dt;
    if (this.swing > 0) this.swing -= dt;
    if (inp.clicked && this.attackCd <= 0) this.attack();

    // --- анимация ---
    this.group.position.copy(this.pos);
    let rot = this.group.rotation.y;
    let diff = this.face - rot;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    rot += diff * Math.min(1, dt * 14);
    this.group.rotation.y = rot;
    this.walk += this.speedNow * dt * 0.9;
    const sw = this.speedNow > 0.1 ? Math.sin(this.walk) * 0.8 : 0;
    this.legL.rotation.x = sw; this.legR.rotation.x = -sw;
    this.armL.rotation.x = -sw * 0.6;
    if (this.swing > 0) this.armR.rotation.x = -2.4 + (1 - this.swing / 0.3) * 3.0;
    else if (this.harvesting) this.armR.rotation.x = -1.2 + Math.sin(this.game.time * 14) * 0.9;
    else this.armR.rotation.x = sw * 0.6;
    this.cape.rotation.x = 0.12 + Math.abs(sw) * 0.25 + Math.sin(this.game.time * 3) * 0.04;
  }

  private attack(): void {
    this.attackCd = 0.55; this.swing = 0.3;
    const fx = Math.sin(this.face), fz = Math.cos(this.face);
    for (const e of this.game.enemies.list) {
      const dx = e.pos.x - this.pos.x, dz = e.pos.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 4 + e.def.scale) continue;
      if ((dx * fx + dz * fz) / Math.max(0.01, d) < 0.35) continue;
      e.hurt(34, this.game);
      e.knock(fx * 3, fz * 3);
    }
    this.game.fx.emit(new THREE.Vector3(this.pos.x + fx * 2, this.pos.y + 1.3, this.pos.z + fz * 2), 5, 0xfff2c0, 4, 0.25, 0);
  }

  updateCamera(dt: number, cam: THREE.PerspectiveCamera): void {
    const hf = this.game.hf;
    const tx = this.pos.x, ty = this.pos.y + 1.7, tz = this.pos.z;
    const cp = Math.cos(this.camPitch), sp = Math.sin(this.camPitch);
    const x = tx - Math.sin(this.camYaw) * cp * this.camDist;
    let y = ty + sp * this.camDist;
    const z = tz - Math.cos(this.camYaw) * cp * this.camDist;
    const g = hf.ground(x, z) + 1.6;
    if (y < g) y = g;
    cam.position.set(x, y, z);
    cam.lookAt(tx, ty, tz);
    void dt;
  }
}
