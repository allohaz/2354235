import * as THREE from 'three';
import type { Assets } from '../world/assets';
import type { NodeKind } from '../world/chunk';
import type { Game } from './game';

export const NODE_INFO: Record<NodeKind, { name: string; amount: number; gain: number }> = {
  wood: { name: 'Лес для вырубки', amount: 120, gain: 20 },
  stone: { name: 'Каменная россыпь', amount: 100, gain: 15 },
  gold: { name: 'Золотая жила', amount: 60, gain: 15 },
};

export class ResourceNode {
  readonly group = new THREE.Group();
  amount: number;
  respawn = 0;
  constructor(readonly kind: NodeKind, readonly pos: THREE.Vector3, readonly chunkKey: string, A: Assets) {
    this.amount = NODE_INFO[kind].amount;
    this.group.position.copy(pos);
    this.group.rotation.y = Math.random() * 6.28;
    const add = (m: THREE.Mesh) => { m.castShadow = m.receiveShadow = true; this.group.add(m); };
    if (kind === 'wood') {
      for (let i = 0; i < 5; i++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 3.4, 8), A.wood);
        log.rotation.z = Math.PI / 2;
        log.position.set(0, 0.5 + Math.floor(i / 3) * 0.85, (i % 3) * 0.9 - (i > 2 ? 0.45 : 0.9));
        add(log);
      }
      const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 0.9, 8), A.darkWood);
      stump.position.set(3, 0.45, 0.5); add(stump);
    } else {
      const color = kind === 'gold' ? 0x4a4540 : 0x9a968f;
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true });
      for (let i = 0; i < 4; i++) {
        const r = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9 + Math.random() * 0.8, 0), mat);
        r.position.set((Math.random() - 0.5) * 3, 0.7, (Math.random() - 0.5) * 3);
        r.rotation.set(Math.random() * 3, Math.random() * 3, 0); add(r);
      }
      if (kind === 'gold') {
        for (let i = 0; i < 5; i++) {
          const n = new THREE.Mesh(new THREE.OctahedronGeometry(0.35, 0), A.gold);
          n.position.set((Math.random() - 0.5) * 3, 1.2 + Math.random(), (Math.random() - 0.5) * 3);
          n.userData.glow = true; this.group.add(n);
        }
      }
    }
  }
  setActive(a: boolean): void { this.group.visible = a; }
}

export class ResourceManager {
  readonly nodes: ResourceNode[] = [];
  constructor(private game: Game) {}

  spawn(kind: NodeKind, x: number, z: number, chunkKey: string): void {
    const n = new ResourceNode(kind, new THREE.Vector3(x, this.game.hf.height(x, z), z), chunkKey, this.game.assets);
    this.nodes.push(n);
    this.game.scene.add(n.group);
  }

  removeChunk(key: string): void {
    for (let i = this.nodes.length - 1; i >= 0; i--) {
      if (this.nodes[i].chunkKey === key) { this.game.scene.remove(this.nodes[i].group); this.nodes.splice(i, 1); }
    }
  }

  nearest(p: THREE.Vector3, r: number): ResourceNode | null {
    let best: ResourceNode | null = null, bd = r;
    for (const n of this.nodes) {
      if (n.amount <= 0) continue;
      const d = Math.hypot(n.pos.x - p.x, n.pos.z - p.z);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  update(dt: number, t: number): void {
    for (const n of this.nodes) {
      if (n.amount <= 0) {
        n.respawn -= dt;
        if (n.respawn <= 0) { n.amount = NODE_INFO[n.kind].amount; n.setActive(true); }
      }
      if (n.kind === 'gold' && n.group.visible) for (const c of n.group.children) if (c.userData.glow) c.rotation.y = t * 2;
    }
  }

  /** Один «такт» добычи; возвращает полученное количество. */
  harvest(n: ResourceNode): number {
    const info = NODE_INFO[n.kind];
    const got = Math.min(info.gain, n.amount);
    n.amount -= got;
    if (n.amount <= 0) { n.respawn = 150; n.setActive(false); }
    return got;
  }
}
