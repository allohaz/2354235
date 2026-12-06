import * as THREE from 'three';
import type { Enemy } from './enemies';
import type { Game } from './game';
import type { Tower } from './towers';

const UP = new THREE.Vector3(0, 1, 0);
const arrowGeo = new THREE.ConeGeometry(0.14, 1.8, 5);
const ballGeo = new THREE.SphereGeometry(0.55, 10, 8);
const orbGeo = new THREE.SphereGeometry(0.5, 10, 8);
const boltGeo = new THREE.CylinderGeometry(0.1, 0.1, 3.2, 5);
const mats = {
  arrow: new THREE.MeshStandardMaterial({ color: 0xd9c08a }),
  ball: new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.5, metalness: 0.5 }),
  orb: new THREE.MeshBasicMaterial({ color: 0x7cc4ff }),
  bolt: new THREE.MeshStandardMaterial({ color: 0x8b5a2b }),
};

interface Proj {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  dur: number;
  arc: number;
  dmg: number;
  splash: number;
  slow: number;
  target: Enemy;
  trail: number;
}

export class Projectiles {
  private list: Proj[] = [];
  constructor(private game: Game) {}

  fire(tower: Tower, from: THREE.Vector3, target: Enemy): void {
    const d = tower.def;
    const dist = from.distanceTo(target.pos);
    const dur = Math.max(0.12, dist / d.projSpeed);
    const to = target.pos.clone().addScaledVector(target.vel, dur);
    to.y = this.game.hf.ground(to.x, to.z) + 1.2 * target.def.scale;
    const [geo, mat] = tower.kind === 'arrow' ? [arrowGeo, mats.arrow] : tower.kind === 'mage' ? [orbGeo, mats.orb] : tower.kind === 'cannon' ? [ballGeo, mats.ball] : [boltGeo, mats.bolt];
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.position.copy(from);
    this.game.scene.add(mesh);
    this.list.push({ mesh, from: from.clone(), to, t: 0, dur, arc: d.arc, dmg: tower.damage, splash: d.splash, slow: d.slow, target, trail: 0 });
    this.game.fx.emit(from, 3, tower.kind === 'mage' ? 0x7cc4ff : 0xffe9b0, 2, 0.25, 0);
  }

  update(dt: number): void {
    const g = this.game;
    const prev = new THREE.Vector3();
    const dir = new THREE.Vector3();
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      prev.copy(p.mesh.position);
      p.t += dt / p.dur;
      const k = Math.min(1, p.t);
      p.mesh.position.lerpVectors(p.from, p.to, k);
      p.mesh.position.y += 4 * p.arc * k * (1 - k);
      dir.subVectors(p.mesh.position, prev);
      if (dir.lengthSq() > 1e-6) p.mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
      p.trail -= dt;
      if (p.trail <= 0 && p.slow > 0) { p.trail = 0.04; g.fx.emit(p.mesh.position, 1, 0x7cc4ff, 0.5, 0.3, 0); }
      if (p.t < 1) continue;

      if (p.splash > 0) {
        g.fx.emit(p.to, 26, 0xffa040, 9, 0.7);
        g.fx.emit(p.to, 14, 0x6b6257, 6, 1.0);
        for (const e of g.enemies.list) {
          if (Math.hypot(e.pos.x - p.to.x, e.pos.z - p.to.z) <= p.splash) e.hurt(p.dmg, g);
        }
      } else if (p.target.alive) {
        p.target.hurt(p.dmg, g, p.slow);
        g.fx.emit(p.to, p.slow > 0 ? 12 : 5, p.slow > 0 ? 0x7cc4ff : 0xffe9b0, 4, 0.4);
      }
      g.scene.remove(p.mesh);
      this.list.splice(i, 1);
    }
  }

  clear(): void { for (const p of this.list) this.game.scene.remove(p.mesh); this.list.length = 0; }
}
