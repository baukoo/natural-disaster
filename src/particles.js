import * as THREE from 'three';

export const particleUniforms = { uScale: { value: 600 } };

const VS = /* glsl */`
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
varying float vAlpha;
varying vec3 vColor;
uniform float uScale;
void main() {
  vAlpha = aAlpha;
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(0.1, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;

const FS = /* glsl */`
uniform sampler2D map;
varying float vAlpha;
varying vec3 vColor;
void main() {
  float a = texture2D(map, gl_PointCoord).a * vAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor, a);
  #include <colorspace_fragment>
}`;

export function pointsMaterial(map, additive = false) {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, uScale: particleUniforms.uScale },
    vertexShader: VS,
    fragmentShader: FS,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

const _c = new THREE.Color();

export class ParticleSystem {
  constructor(scene, map, { max = 1000, additive = false, gravity = 0, drag = 0, grow = 0 } = {}) {
    this.max = max; this.gravity = gravity; this.drag = drag; this.grow = grow;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.base = new Float32Array(max);
    this.cursor = 0;
    this.live = 0;
    const g = new THREE.BufferGeometry();
    const mk = (arr, n) => new THREE.BufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', mk(this.pos, 3));
    g.setAttribute('aColor', mk(this.col, 3));
    g.setAttribute('aSize', mk(this.size, 1));
    g.setAttribute('aAlpha', mk(this.alpha, 1));
    this.geo = g;
    this.points = new THREE.Points(g, pointsMaterial(map, additive));
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
    scene.add(this.points);
  }

  emit(x, y, z, vx, vy, vz, life, size, color, alpha = 1) {
    const i = this.cursor;
    this.cursor = (i + 1) % this.max;
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    _c.set(color);
    this.col[i3] = _c.r; this.col[i3 + 1] = _c.g; this.col[i3 + 2] = _c.b;
    this.size[i] = size;
    this.life[i] = life; this.maxLife[i] = life;
    this.base[i] = alpha;
    this.alpha[i] = alpha;
    this.live = Math.max(this.live, 2);
  }

  clear() {
    this.life.fill(0); this.alpha.fill(0);
    this.live = 2;
  }

  update(dt) {
    if (this.live <= 0) return;
    let any = false;
    const drag = Math.exp(-this.drag * dt);
    const { pos, vel, life, maxLife, alpha, size, base } = this;
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      if (life[i] <= 0) { alpha[i] = 0; continue; }
      any = true;
      const i3 = i * 3;
      vel[i3 + 1] += this.gravity * dt;
      vel[i3] *= drag; vel[i3 + 1] *= drag; vel[i3 + 2] *= drag;
      pos[i3] += vel[i3] * dt; pos[i3 + 1] += vel[i3 + 1] * dt; pos[i3 + 2] += vel[i3 + 2] * dt;
      size[i] += this.grow * dt;
      const k = life[i] / maxLife[i];
      alpha[i] = base[i] * Math.min(1, k * 2.2) * Math.min(1, (1 - k) * 12 + 0.15);
    }
    const a = this.geo.attributes;
    a.position.needsUpdate = true; a.aAlpha.needsUpdate = true; a.aSize.needsUpdate = true; a.aColor.needsUpdate = true;
    if (!any) this.live--; else this.live = 2;
  }
}

// Lluvia como segmentos alrededor de la camara
export class Rain {
  constructor(scene) {
    this.N = 5000;
    this.drops = new Float32Array(this.N * 3);
    this.speed = new Float32Array(this.N);
    this.positions = new Float32Array(this.N * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.mat = new THREE.LineBasicMaterial({ color: 0xbfd4ff, transparent: true, opacity: 0.38, depthWrite: false });
    this.lines = new THREE.LineSegments(g, this.mat);
    this.lines.frustumCulled = false;
    scene.add(this.lines);
    this.intensity = 0;
    this.target = 0;
    this.color = new THREE.Color(0xbfd4ff);
    this.targetColor = new THREE.Color(0xbfd4ff);
    for (let i = 0; i < this.N; i++) { this.drops[i * 3 + 1] = -9999; this.speed[i] = 24 + Math.random() * 10; }
  }

  update(dt, cam, sheltered, wind) {
    this.intensity += (this.target - this.intensity) * Math.min(1, dt * 0.8);
    this.color.lerp(this.targetColor, Math.min(1, dt * 2));
    this.mat.color.copy(this.color);
    const n = Math.floor(this.N * this.intensity);
    this.lines.visible = n > 10;
    if (!this.lines.visible) return;
    const d = this.drops, p = this.positions;
    const wx = wind.x * 0.06, wz = wind.z * 0.06;
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      d[i3 + 1] -= this.speed[i] * dt;
      d[i3] += wind.x * dt * 0.4; d[i3 + 2] += wind.z * dt * 0.4;
      let dx = d[i3] - cam.x, dz = d[i3 + 2] - cam.z;
      if (d[i3 + 1] < Math.max(0, cam.y - 18) || Math.abs(dx) > 32 || Math.abs(dz) > 32) {
        d[i3] = cam.x + (Math.random() - 0.5) * 64;
        d[i3 + 2] = cam.z + (Math.random() - 0.5) * 64;
        d[i3 + 1] = cam.y + 8 + Math.random() * 22;
        dx = d[i3] - cam.x; dz = d[i3 + 2] - cam.z;
      }
      // bajo techo: no dibujar gotas cerca
      const hide = sheltered && dx * dx + dz * dz < 64;
      const j = i * 6;
      if (hide) { p[j + 1] = p[j + 4] = -9999; continue; }
      p[j] = d[i3]; p[j + 1] = d[i3 + 1]; p[j + 2] = d[i3 + 2];
      p[j + 3] = d[i3] - wx; p[j + 4] = d[i3 + 1] - 0.9; p[j + 5] = d[i3 + 2] - wz;
    }
    this.geo.setDrawRange(0, n * 2);
    this.geo.attributes.position.needsUpdate = true;
  }
}
