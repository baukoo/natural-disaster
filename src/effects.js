import * as THREE from 'three';
import { ParticleSystem } from './particles.js';

const rnd = (a, b) => a + Math.random() * (b - a);

export class Effects {
  constructor(game) {
    this.g = game;
    const s = game.scene, t = game.tex;
    this.fire = new ParticleSystem(s, t.soft, { max: 1800, additive: true, gravity: 3, drag: 2.2 });
    this.smoke = new ParticleSystem(s, t.soft, { max: 1800, gravity: 1.4, drag: 1.2, grow: 2.4 });
    this.dust = new ParticleSystem(s, t.soft, { max: 2600, gravity: -0.4, drag: 1.6, grow: 1.8 });
    this.debris = new ParticleSystem(s, t.soft, { max: 900, gravity: -20, drag: 0.2 });
    this.splash = new ParticleSystem(s, t.soft, { max: 900, gravity: -14, drag: 0.6 });
    this.steam = new ParticleSystem(s, t.soft, { max: 700, gravity: 1.6, drag: 1, grow: 1.4 });
    this.systems = [this.fire, this.smoke, this.dust, this.debris, this.splash, this.steam];

    // pool fijo de luces (no cambia el numero de luces => no recompila shaders)
    this.lights = [];
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xff8a3a, 0, 70, 2);
      l.userData = { t: 0, dur: 1, peak: 0 };
      s.add(l);
      this.lights.push(l);
    }
    this.flashes = [];
    this.craters = [];
    this.flashMat = new THREE.SpriteMaterial({ map: t.glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.ringMat = new THREE.MeshBasicMaterial({ map: t.ring, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.craterMat = new THREE.MeshBasicMaterial({ map: t.crater, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.ringGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.craterGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  }

  light(p, color, intensity, dur) {
    let best = this.lights[0];
    for (const l of this.lights) if (l.intensity < best.intensity) best = l;
    best.position.copy(p);
    best.color.set(color);
    best.userData = { t: 0, dur, peak: intensity };
    best.intensity = intensity;
  }

  explosion(p, size = 1) {
    const s = size;
    for (let i = 0; i < 90 * s; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, sp = rnd(4, 16) * s;
      const r = Math.sqrt(1 - u * u);
      this.fire.emit(p.x, p.y + 0.5, p.z, Math.cos(a) * r * sp, Math.abs(u) * sp + 3, Math.sin(a) * r * sp, rnd(0.4, 1.1), rnd(2.5, 5) * s, Math.random() < 0.5 ? 0xffa040 : 0xff5a1a, 1);
    }
    for (let i = 0; i < 50 * s; i++) {
      const a = Math.random() * Math.PI * 2, sp = rnd(1, 7) * s;
      this.smoke.emit(p.x + rnd(-1, 1), p.y + rnd(0, 2), p.z + rnd(-1, 1), Math.cos(a) * sp, rnd(2, 8), Math.sin(a) * sp, rnd(2.5, 5), rnd(3, 6) * s, Math.random() < 0.5 ? 0x2b2622 : 0x4a423a, 0.75);
    }
    for (let i = 0; i < 40 * s; i++) {
      const a = Math.random() * Math.PI * 2, sp = rnd(6, 20);
      this.debris.emit(p.x, p.y + 0.5, p.z, Math.cos(a) * sp, rnd(6, 18), Math.sin(a) * sp, rnd(1, 2.2), rnd(0.4, 0.9), 0x2a2018, 1);
    }
    const fl = new THREE.Sprite(this.flashMat.clone());
    fl.position.copy(p); fl.position.y += 1;
    fl.scale.setScalar(4 * s);
    fl.userData = { t: 0, dur: 0.5, kind: 'flash', s: 22 * s };
    this.g.scene.add(fl); this.flashes.push(fl);
    const ring = new THREE.Mesh(this.ringGeo, this.ringMat.clone());
    ring.position.set(p.x, Math.max(0.15, p.y + 0.2), p.z);
    ring.userData = { t: 0, dur: 0.7, kind: 'ring', s: 30 * s };
    this.g.scene.add(ring); this.flashes.push(ring);
    this.light(new THREE.Vector3(p.x, p.y + 3, p.z), 0xff8a3a, 900 * s, 0.9);
  }

  dustBurst(p, radius, count = 60, color = 0x9a8f80) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * radius;
      const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      this.dust.emit(x, p.y + rnd(0, 2), z, Math.cos(a) * rnd(1, 5), rnd(0.5, 3), Math.sin(a) * rnd(1, 5), rnd(3, 6), rnd(3, 6), color, 0.55);
    }
  }

  splashAt(p, n = 20) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = rnd(1, 5);
      this.splash.emit(p.x, p.y, p.z, Math.cos(a) * sp, rnd(3, 8), Math.sin(a) * sp, rnd(0.6, 1.2), rnd(0.6, 1.4), 0xdfefff, 0.8);
    }
  }

  crater(p, r) {
    const m = new THREE.Mesh(this.craterGeo, this.craterMat);
    m.position.set(p.x, 0.04 + Math.random() * 0.01, p.z);
    m.scale.set(r * 2, 1, r * 2);
    m.rotation.y = Math.random() * Math.PI;
    this.g.scene.add(m);
    this.craters.push(m);
    if (this.craters.length > 40) this.g.scene.remove(this.craters.shift());
  }

  clear() {
    for (const c of this.craters) this.g.scene.remove(c);
    this.craters = [];
    for (const f of this.flashes) { this.g.scene.remove(f); f.material.dispose(); }
    this.flashes = [];
    for (const s of this.systems) s.clear();
    for (const l of this.lights) l.intensity = 0;
  }

  update(dt) {
    for (const s of this.systems) s.update(dt);
    for (const l of this.lights) {
      if (l.intensity <= 0) continue;
      l.userData.t += dt;
      const k = 1 - l.userData.t / l.userData.dur;
      l.intensity = k > 0 ? l.userData.peak * k * k : 0;
    }
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      const u = f.userData;
      u.t += dt;
      const k = u.t / u.dur;
      if (k >= 1) { this.g.scene.remove(f); f.material.dispose(); this.flashes.splice(i, 1); continue; }
      const sc = u.s * (0.3 + k * 0.9);
      if (u.kind === 'ring') f.scale.set(sc, 1, sc); else f.scale.setScalar(sc);
      f.material.opacity = 1 - k;
    }
  }
}
