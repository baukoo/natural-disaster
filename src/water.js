import * as THREE from 'three';

const SIZE = 280, SEG = 110;
const _foam = new THREE.Color(0xe8f4f8);
const _deep = new THREE.Color(0x2a6a86);
const _tmp = new THREE.Color();

export class Water {
  constructor(game) {
    this.g = game;
    this.flood = -2;
    this.receding = false;
    this.tsunami = null;
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG).rotateX(-Math.PI / 2);
    const n = geo.attributes.position.count;
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.geo = geo;
    this.base = Float32Array.from(geo.attributes.position.array);
    this.mat = new THREE.MeshStandardMaterial({
      color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.82,
      roughness: 0.12, metalness: 0.15, side: THREE.DoubleSide, depthWrite: false,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.renderOrder = 1;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    game.scene.add(this.mesh);
    this._flow = new THREE.Vector3();
  }

  reset() {
    this.flood = -2;
    this.receding = false;
    this.tsunami = null;
    this.mesh.visible = false;
  }

  recede() { this.receding = true; }

  active() { return this.flood > -0.6 || !!this.tsunami; }

  waveHeight(w, x, z) {
    const s = (w.axis === 'x' ? x : z) * w.dir;
    const b = w.front - s;
    if (b < 0) return w.H * Math.exp(b / 2.6) - 0.6;
    return w.H * Math.exp(-b / 30) - 0.6;
  }

  levelAt(x, z) {
    let h = this.flood;
    if (this.tsunami) h = Math.max(h, this.waveHeight(this.tsunami, x, z));
    return h;
  }

  flowAt(x, z, out = this._flow) {
    out.set(0, 0, 0);
    const w = this.tsunami;
    if (!w) return out;
    const s = (w.axis === 'x' ? x : z) * w.dir;
    const b = w.front - s;
    if (b < -4) return out;
    const h = this.waveHeight(w, x, z);
    if (h <= 0) return out;
    const f = Math.min(1, h / w.H) * (b < 45 ? 1.15 : 0.5);
    const sp = w.speed * f;
    if (w.axis === 'x') out.x = sp * w.dir; else out.z = sp * w.dir;
    return out;
  }

  update(dt, t) {
    if (this.receding) {
      this.flood -= dt * 0.9;
      if (this.flood < -2) { this.flood = -2; this.receding = false; }
    }
    const vis = this.flood > -0.7 || !!this.tsunami;
    this.mesh.visible = vis;
    if (!vis) return;
    const pos = this.geo.attributes.position.array;
    const col = this.geo.attributes.color.array;
    const base = this.base;
    const w = this.tsunami;
    for (let i = 0; i < pos.length; i += 3) {
      const x = base[i], z = base[i + 2];
      let h = this.flood + Math.sin(x * 0.21 + t * 1.3) * 0.12 + Math.cos(z * 0.17 + t * 1.1) * 0.12;
      let foam = 0;
      if (w) {
        const wh = this.waveHeight(w, x, z);
        if (wh > h) {
          const s = (w.axis === 'x' ? x : z) * w.dir;
          const b = w.front - s;
          h = wh + Math.sin(x * 0.4 + z * 0.3 + t * 3) * 0.25;
          foam = Math.max(0, 1 - Math.abs(b - 1) / 6);
        }
      }
      pos[i + 1] = h;
      _tmp.copy(_deep).lerp(_foam, foam);
      col[i] = _tmp.r; col[i + 1] = _tmp.g; col[i + 2] = _tmp.b;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
}
