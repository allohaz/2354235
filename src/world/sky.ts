import * as THREE from 'three';
import { VIEW_DIST } from '../config';

export const FOG_COLOR = 0xb7cde0;

export class Sky {
  readonly dome: THREE.Mesh;
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;

  constructor(scene: THREE.Scene) {
    scene.background = new THREE.Color(FOG_COLOR);
    // плотность подобрана так, чтобы на 0.8*VIEW_DIST видимость была ~2%
    scene.fog = new THREE.FogExp2(FOG_COLOR, 1.98 / (VIEW_DIST * 0.8));

    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(0x3f7fc4) }, mid: { value: new THREE.Color(0x9cc3e6) }, hor: { value: new THREE.Color(FOG_COLOR) }, sunDir: { value: new THREE.Vector3(0.6, 0.5, 0.5).normalize() } },
      vertexShader: 'varying vec3 vP; void main(){ vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 hor; uniform vec3 sunDir;
        void main(){ float h=clamp(vP.y,0.0,1.0); vec3 c=mix(hor,mid,smoothstep(0.0,0.18,h)); c=mix(c,top,smoothstep(0.15,0.7,h));
          float s=max(dot(normalize(vP),sunDir),0.0); c+=vec3(1.0,0.85,0.55)*(pow(s,600.0)*2.0+pow(s,8.0)*0.25);
          gl_FragColor=vec4(c,1.0); }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), mat);
    this.dome.scale.setScalar(VIEW_DIST * 1.05);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;
    scene.add(this.dome);

    this.hemi = new THREE.HemisphereLight(0xbcd6f5, 0x5d5a3c, 0.75);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff0d2, 2.7);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const c = this.sun.shadow.camera;
    c.left = -110; c.right = 110; c.top = 110; c.bottom = -110; c.near = 1; c.far = 500;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.6;
    scene.add(this.sun, this.sun.target);
  }

  /** Привязывает небо и тень солнца к камере/игроку. */
  follow(cam: THREE.Vector3, focus: THREE.Vector3): void {
    this.dome.position.copy(cam);
    const d = new THREE.Vector3(0.6, 0.5, 0.5).normalize();
    // шаг привязки к сетке теневой карты убирает мерцание
    const q = 1;
    const fx = Math.round(focus.x / q) * q, fy = Math.round(focus.y / q) * q, fz = Math.round(focus.z / q) * q;
    this.sun.target.position.set(fx, fy, fz);
    this.sun.position.set(fx + d.x * 250, fy + d.y * 250, fz + d.z * 250);
  }
}
