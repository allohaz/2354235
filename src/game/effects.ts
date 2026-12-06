import * as THREE from 'three';

/** Простая система частиц на одном THREE.Points (аддитивная). */
export class Effects {
  private readonly max = 900;
  private pos = new Float32Array(this.max * 3);
  private col = new Float32Array(this.max * 3);
  private vel = new Float32Array(this.max * 3);
  private life = new Float32Array(this.max);
  private grav = new Float32Array(this.max);
  private cursor = 0;
  private points: THREE.Points;
  private geo = new THREE.BufferGeometry();
  private c = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.pos.fill(-9999);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const mat = new THREE.PointsMaterial({ size: 1.1, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  emit(p: THREE.Vector3, count: number, color: number, speed: number, life: number, gravity = 6): void {
    this.c.set(color);
    for (let n = 0; n < count; n++) {
      const i = this.cursor; this.cursor = (this.cursor + 1) % this.max;
      this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
      const a = Math.random() * Math.PI * 2, e = Math.random() * 1.2;
      this.vel[i * 3] = Math.cos(a) * speed * Math.random(); this.vel[i * 3 + 1] = (0.4 + e) * speed; this.vel[i * 3 + 2] = Math.sin(a) * speed * Math.random();
      this.col[i * 3] = this.c.r; this.col[i * 3 + 1] = this.c.g; this.col[i * 3 + 2] = this.c.b;
      this.life[i] = life * (0.6 + Math.random() * 0.6);
      this.grav[i] = gravity;
    }
  }

  update(dt: number): void {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.pos[i * 3 + 1] = -9999; continue; }
      this.life[i] -= dt;
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const f = Math.min(1, this.life[i] * 2);
      this.col[i * 3] *= 1 - dt * 0.6 * (1 - f); this.col[i * 3 + 1] *= 1 - dt * 0.6 * (1 - f); this.col[i * 3 + 2] *= 1 - dt * 0.6 * (1 - f);
    }
    (this.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }
}
