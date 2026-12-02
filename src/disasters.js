import * as THREE from 'three';
import { pointsMaterial } from './particles.js';
import { FLOOR_H } from './city.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const _v = new THREE.Vector3();
const _c = new THREE.Color();

export const DISASTER_INFO = {
  tornado:    { name: 'TORNADO',              hint: '¡Aléjate del embudo! Los escombros salen volando.' },
  earthquake: { name: 'TERREMOTO',            hint: '¡Sal de los edificios y busca un espacio abierto!' },
  flood:      { name: 'INUNDACIÓN',           hint: '¡El agua sube! Trepa a lo más alto con las escaleras amarillas.' },
  meteors:    { name: 'LLUVIA DE METEORITOS', hint: '¡Muévete sin parar y busca techo sólido!' },
  acid:       { name: 'LLUVIA ÁCIDA',         hint: '¡Ponte bajo techo! El ácido derrite los edificios desde arriba.' },
  tsunami:    { name: 'TSUNAMI',              hint: '¡Ola gigante en camino! Sube a un techo alto YA.' },
};

const WATERY = new Set(['flood', 'tsunami']);

export function pickDisasters(round, last = []) {
  const all = Object.keys(DISASTER_INFO);
  const pool = all.filter((id) => !last.includes(id));
  const first = pool[Math.floor(Math.random() * pool.length)];
  const comboChance = round >= 6 ? Math.min(0.65, 0.35 + (round - 6) * 0.05) : 0;
  if (Math.random() < comboChance) {
    const opts = all.filter((id) => id !== first && !(WATERY.has(id) && WATERY.has(first)));
    return [first, opts[Math.floor(Math.random() * opts.length)]];
  }
  return [first];
}

class Base {
  constructor(id, g, intensity, duration) {
    this.id = id; this.g = g; this.intensity = intensity; this.duration = duration;
    this.t = 0;
    this.info = DISASTER_INFO[id];
  }
  start() {}
  update(dt) { this.t += dt; }
  end() {}
}

// ------------------------------------------------------------------ TORNADO
class Tornado extends Base {
  start() {
    const g = this.g;
    const a = Math.random() * Math.PI * 2;
    this.pos = new THREE.Vector3(Math.cos(a) * 78, 0, Math.sin(a) * 78);
    this.heading = new THREE.Vector3(-Math.cos(a), 0, -Math.sin(a));
    this.speed = 4 + this.intensity * 1.3;
    this.R = 13 + this.intensity * 2.5;
    this.core = 4;
    this.target = this.newTarget();
    this.retarget = 9;
    this.lt = 3;
    this.H = 72;

    this.group = new THREE.Group();
    g.scene.add(this.group);
    this.funMat = new THREE.MeshLambertMaterial({ color: 0x847d72, map: g.tex.streaks, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
    this.layers = [];
    const NL = 18;
    for (let i = 0; i < NL; i++) {
      const y0 = (i / NL) * this.H, y1 = ((i + 1) / NL) * this.H;
      const geo = new THREE.CylinderGeometry(this.radiusAt(y1), this.radiusAt(y0), y1 - y0 + 0.6, 30, 1, true);
      geo.translate(0, (y0 + y1) / 2, 0);
      const m = new THREE.Mesh(geo, this.funMat);
      m.userData.spin = 3.2 - i * 0.1 + Math.random() * 0.6;
      m.renderOrder = 4;
      this.group.add(m);
      this.layers.push(m);
    }
    const cloud = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), new THREE.MeshLambertMaterial({ color: 0x3c4045, transparent: true, opacity: 0.92, depthWrite: false }));
    cloud.scale.set(46, 7, 46);
    cloud.position.y = this.H + 2;
    this.group.add(cloud);
    this.cloud = cloud;

    // particulas de polvo girando
    const N = this.N = 2600;
    this.ph = new Float32Array(N); this.pa = new Float32Array(N); this.pr = new Float32Array(N); this.pu = new Float32Array(N); this.skirt = new Uint8Array(N);
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N), alpha = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const sk = i < N * 0.3;
      this.skirt[i] = sk ? 1 : 0;
      this.ph[i] = sk ? Math.random() * 4 : Math.pow(Math.random(), 1.4) * this.H;
      this.pa[i] = Math.random() * Math.PI * 2;
      this.pr[i] = sk ? rnd(3, 13) : rnd(0.6, 1.25);
      this.pu[i] = rnd(0.6, 1.4);
      _c.set(Math.random() < 0.5 ? 0x6e6152 : 0x8d8274);
      col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
      size[i] = sk ? rnd(3, 7) : rnd(2, 5);
      alpha[i] = sk ? 0.45 : 0.55;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
    this.pgeo = geo;
    this.points = new THREE.Points(geo, pointsMaterial(g.tex.soft));
    this.points.frustumCulled = false;
    g.scene.add(this.points);
  }

  radiusAt(y) { return 1.6 + Math.pow(y / this.H, 1.8) * 24; }

  newTarget() {
    const g = this.g;
    if (g.playerActive() && Math.random() < 0.22 + 0.1 * this.intensity) return new THREE.Vector3(g.player.pos.x, 0, g.player.pos.z);
    return new THREE.Vector3(rnd(-55, 55), 0, rnd(-55, 55));
  }

  update(dt) {
    super.update(dt);
    const g = this.g;
    // movimiento
    this.retarget -= dt;
    _v.copy(this.target).sub(this.pos); _v.y = 0;
    if (_v.length() < 6 || this.retarget <= 0) { this.target = this.newTarget(); this.retarget = rnd(9, 16); }
    _v.normalize();
    this.heading.lerp(_v, Math.min(1, dt * 0.5)).normalize();
    this.pos.addScaledVector(this.heading, this.speed * dt);
    this.group.position.copy(this.pos);
    this.group.position.x += Math.sin(this.t * 0.8) * 0.6;
    for (const l of this.layers) {
      l.rotation.y += l.userData.spin * dt;
      l.position.x = Math.sin(this.t * 0.6 + l.position.y * 0.05) * l.position.y * 0.03;
    }
    this.cloud.rotation.y += dt * 0.25;

    // particulas
    const pos = this.pgeo.attributes.position.array;
    for (let i = 0; i < this.N; i++) {
      let h = this.ph[i];
      let r;
      if (this.skirt[i]) {
        this.pa[i] += dt * (9 / (1 + this.pr[i] * 0.25));
        h += dt * this.pu[i] * 1.5;
        if (h > 5) h = 0;
        r = this.pr[i];
      } else {
        h += dt * (3 + h * 0.12) * this.pu[i];
        if (h > this.H) h = Math.random() * 3;
        r = this.radiusAt(h) * this.pr[i];
        this.pa[i] += dt * (7 / (1 + r * 0.12));
      }
      this.ph[i] = h;
      pos[i * 3] = this.pos.x + Math.cos(this.pa[i]) * r;
      pos[i * 3 + 1] = h;
      pos[i * 3 + 2] = this.pos.z + Math.sin(this.pa[i]) * r;
    }
    this.pgeo.attributes.position.needsUpdate = true;

    // fisica de bloques
    const R = this.R, px = this.pos.x, pz = this.pos.z;
    const city = g.city;
    for (const b of city.blocks) {
      if (b.dead || b.kind === 'terrain') continue;
      const t = b.freed ? b.body.translation() : b.p;
      const dx = t.x - px, dz = t.z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 > R * R * 1.4 || t.y > this.H) continue;
      const d = Math.sqrt(d2) + 0.001;
      const c = 1 - d / R;
      if (!b.freed) {
        if (c <= 0) continue;
        const weak = b.kind === 'car' || b.kind === 'tree' || b.kind === 'prop' || b.kind === 'roof' ? 3.5 : b.kind === 'built' ? 1.6 : 0.9;
        if (Math.random() < Math.pow(c, 1.3) * dt * weak * this.intensity) {
          const n = city.free(b);
          if (n > 10) { g.effects.dustBurst({ x: t.x, y: 0, z: t.z }, 6, 50); g.audio.collapse(g.camera.position.distanceTo(t)); }
        }
        continue;
      }
      const cc = Math.max(0, c);
      if (c < -0.15) continue;
      const tx = -dz / d, tz = dx / d, ix = -dx / d, iz = -dz / d;
      const high = t.y > 42;
      const tan = 8 + 22 * cc, inw = (4 + 10 * cc) * (high ? -1.6 : 1);
      const vx = tx * tan + ix * inw, vz = tz * tan + iz * inw, vy = high ? -2 : 4 + 22 * cc;
      const v = b.body.linvel();
      const m = b.body.mass();
      const k = Math.min(1, dt * 2.2) * (0.35 + cc) * (m > 30 ? 0.5 : 1);
      b.body.applyImpulse({ x: (vx - v.x) * m * k, y: (vy - v.y) * m * k, z: (vz - v.z) * m * k }, true);
    }

    // jugador
    let dist = 200;
    if (g.playerActive() || g.state === 'menu') {
      const cp = g.state === 'menu' ? g.camera.position : g.player.pos;
      dist = Math.hypot(cp.x - px, cp.z - pz);
    }
    if (g.playerActive()) {
      const p = g.player;
      const dx = p.pos.x - px, dz = p.pos.z - pz;
      const d = Math.hypot(dx, dz) + 0.001;
      const c = 1 - d / R;
      if (c > 0 && p.pos.y < this.H) {
        const tx = -dz / d, tz = dx / d, ix = -dx / d, iz = -dz / d;
        p.push(tx * (6 + 18 * c) + ix * (3 + 9 * c), tz * (6 + 18 * c) + iz * (3 + 9 * c), dt * 3 * c);
        if (c > 0.5 && p.pos.y < 50) p.vel.y += 32 * c * dt;
        if (d < this.core + 1.5) p.damage(14 * this.intensity * dt, 'tornado');
      }
    }
    g.audio.want('wind', Math.max(0.25, 1 - Math.max(0, dist - R) / 70));
    g.addShake(0.12 * Math.max(0, 1 - dist / (R * 2.5)));
    g.wantRain(0.45);
    this.lt -= dt;
    if (this.lt <= 0) { this.lt = rnd(5, 12); g.atmo.lightning(); }
  }

  end() {
    const g = this.g;
    g.scene.remove(this.group, this.points);
    for (const l of this.layers) l.geometry.dispose();
    this.cloud.geometry.dispose(); this.cloud.material.dispose();
    this.funMat.dispose();
    this.pgeo.dispose(); this.points.material.dispose();
  }
}

// ------------------------------------------------------------------ TERREMOTO
class Earthquake extends Base {
  start() {
    for (const b of this.g.city.buildings) {
      b.qs = 0;
      // ~1/3 de los edificios son antisismicos y casi nunca caen
      b.sturdy = Math.random() < 0.35;
      b.qt = rnd(6, 22) - b.floors * 1.2 + (b.sturdy ? 30 : 0);
    }
    this.kick = 0;
  }

  env() {
    const t = this.t, D = this.duration;
    const e = Math.min(1, t / 5) * Math.min(1, Math.max(0, (D - t) / 4));
    return e * (0.72 + 0.28 * Math.sin(t * 0.9));
  }

  update(dt) {
    super.update(dt);
    const g = this.g, city = g.city;
    const e = Math.max(0, this.env());
    const amp = e * (0.7 + 0.2 * this.intensity);
    g.addShake(0.2 * amp);
    g.audio.want('rumble', e);
    g.audio.want('wind', 0.12);

    for (const b of city.buildings) {
      if (b.down) continue;
      b.qs += dt * amp * rnd(0.6, 1.4);
      if (b.qs > b.qt) {
        const f = b.floors > 1 ? Math.floor(Math.random() * Math.min(b.floors, 3)) : 0;
        const n = city.freeFloor(b, f);
        b.qs = 0; b.qt = rnd(10, 22) + (b.sturdy ? 30 : 0);
        if (n > 0) {
          g.effects.dustBurst({ x: b.cx, y: f * FLOOR_H, z: b.cz }, Math.max(b.w, b.d) * 0.6, 90);
          g.audio.collapse(g.camera.position.distanceTo(_v.set(b.cx, f * FLOOR_H, b.cz)));
        }
      }
    }

    this.kick -= dt;
    if (this.kick <= 0 && amp > 0.05) {
      this.kick = 0.09;
      for (const b of city.active) {
        if (b.dead) continue;
        const m = b.body.mass(), s = amp * m * 1.5;
        b.body.applyImpulse({ x: (Math.random() - 0.5) * s, y: Math.random() * s * 0.35, z: (Math.random() - 0.5) * s }, true);
      }
      if (Math.random() < amp * 0.6) {
        const b = city.blocks[Math.floor(Math.random() * city.blocks.length)];
        if (b && !b.freed && (b.kind === 'prop' || b.kind === 'car' || b.kind === 'tree')) city.free(b);
      }
      // polvo del suelo
      const cp = g.camera.position;
      g.effects.dustBurst({ x: cp.x + rnd(-25, 25), y: 0, z: cp.z + rnd(-25, 25) }, 3, Math.ceil(6 * amp), 0xa89a84);
    }

    if (g.playerActive() && g.player.grounded) {
      g.player.ext.x += (Math.random() - 0.5) * amp * 70 * dt;
      g.player.ext.z += (Math.random() - 0.5) * amp * 70 * dt;
    }
  }
}

// ------------------------------------------------------------------ INUNDACION
class Flood extends Base {
  start() {
    const g = this.g;
    this.target = Math.min(13.5, 5.5 + this.intensity * 1.6);
    g.water.receding = false;
    g.water.flood = Math.max(g.water.flood, -0.6);
    this.rate = (this.target + 0.6) / (this.duration * 0.55);
    this.lt = 4;
    this.ct = 0;
  }

  update(dt) {
    super.update(dt);
    const g = this.g;
    g.water.flood = Math.min(this.target, g.water.flood + this.rate * dt);
    g.wantRain(0.75);
    g.audio.want('water', 0.55);
    g.audio.want('wind', 0.35);
    this.lt -= dt;
    if (this.lt < 0) { this.lt = rnd(5, 11); g.atmo.lightning(); }
    this.ct -= dt;
    if (this.ct <= 0) {
      this.ct = 0.25;
      const lvl = g.water.flood;
      for (const b of g.city.blocks) {
        if (b.freed || b.dead) continue;
        if ((b.kind === 'car' || b.kind === 'prop' || (b.kind === 'tree' && lvl > 2.5)) && lvl > b.p.y - b.hy + 0.6) g.city.free(b, false);
      }
    }
  }
}

// ------------------------------------------------------------------ METEORITOS
class Meteors extends Base {
  start() {
    this.list = [];
    this.spawn = 1.5;
    this.rate = 0.55 + 0.45 * this.intensity;
    this.geo = new THREE.IcosahedronGeometry(1, 1);
    this.mat = new THREE.MeshStandardMaterial({ color: 0x3a2a20, emissive: 0xff5a10, emissiveIntensity: 2.4, roughness: 0.8, flatShading: true });
    this.glowMat = new THREE.SpriteMaterial({ map: this.g.tex.glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.ray = new this.g.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  }

  launch() {
    const g = this.g;
    let tx, tz;
    if (g.playerActive() && Math.random() < 0.35) { tx = g.player.pos.x + rnd(-9, 9); tz = g.player.pos.z + rnd(-9, 9); }
    else { tx = rnd(-62, 62); tz = rnd(-62, 62); }
    const s = rnd(0.7, 1.4) * (0.75 + 0.25 * this.intensity);
    const dir = new THREE.Vector3(rnd(-0.5, 0.5), -1, rnd(-0.5, 0.5)).normalize();
    const speed = rnd(48, 66);
    const pos = new THREE.Vector3(tx, 0, tz).addScaledVector(dir, -150);
    const mesh = new THREE.Mesh(this.geo, this.mat);
    mesh.scale.setScalar(s);
    const glow = new THREE.Sprite(this.glowMat);
    glow.scale.setScalar(7);
    mesh.add(glow);
    mesh.position.copy(pos);
    g.scene.add(mesh);
    this.list.push({ mesh, pos, dir, speed, s });
  }

  update(dt) {
    super.update(dt);
    const g = this.g;
    this.spawn -= dt;
    if (this.spawn <= 0 && this.t < this.duration - 2) { this.spawn = rnd(0.4, 1.6) / this.rate; this.launch(); }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const m = this.list[i];
      const step = m.speed * dt;
      this.ray.origin = { x: m.pos.x, y: m.pos.y, z: m.pos.z };
      this.ray.dir = { x: m.dir.x, y: m.dir.y, z: m.dir.z };
      const hit = g.physics.castRay(this.ray, step, true, undefined, undefined, g.player.collider);
      let boom = null;
      if (hit) boom = m.pos.clone().addScaledVector(m.dir, hit.timeOfImpact);
      else {
        m.pos.addScaledVector(m.dir, step);
        if (m.pos.y <= 0.2) boom = m.pos.clone().setY(0);
        else if (g.playerActive() && m.pos.distanceTo(g.player.pos) < m.s + 1) boom = m.pos.clone();
      }
      m.mesh.position.copy(m.pos);
      m.mesh.rotation.x += dt * 3; m.mesh.rotation.y += dt * 2;
      for (let k = 0; k < 3; k++) {
        g.effects.fire.emit(m.pos.x + rnd(-0.5, 0.5) * m.s, m.pos.y + rnd(-0.5, 0.5) * m.s, m.pos.z + rnd(-0.5, 0.5) * m.s, -m.dir.x * 4 + rnd(-1, 1), -m.dir.y * 4, -m.dir.z * 4 + rnd(-1, 1), rnd(0.3, 0.6), rnd(2, 3.5) * m.s, 0xff7a2a, 1);
      }
      g.effects.smoke.emit(m.pos.x, m.pos.y, m.pos.z, rnd(-0.5, 0.5), 0.5, rnd(-0.5, 0.5), rnd(1.5, 3), 2.5 * m.s, 0x3b3430, 0.5);
      if (boom) {
        this.explode(m, boom);
        g.scene.remove(m.mesh);
        this.list.splice(i, 1);
      }
    }
    g.audio.want('wind', 0.2);
  }

  explode(m, p) {
    const g = this.g;
    const r = 3 + m.s * 2.3;
    g.effects.explosion(p, m.s);
    if (p.y < 0.6) g.effects.crater(p, r * 0.75);
    const d = g.camera.position.distanceTo(p);
    g.audio.explosion(d);
    g.addShake(Math.max(0, 1.3 * m.s * (1 - d / 60)));
    for (const b of g.city.blocks) {
      if (b.dead || b.kind === 'terrain') continue;
      const t = b.freed ? b.body.translation() : b.p;
      const dx = t.x - p.x, dy = t.y - p.y, dz = t.z - p.z;
      const dd = Math.sqrt(dx * dx + dy * dy + dz * dz) + 0.01;
      if (dd > r + b.rad) continue;
      g.city.free(b);
      const k = (1 - Math.min(1, dd / (r + b.rad))) * 16 + 4;
      const mass = b.body.mass();
      b.body.applyImpulse({ x: (dx / dd) * k * mass, y: ((dy / dd) * 0.5 + 0.6) * k * mass, z: (dz / dd) * k * mass }, true);
    }
    if (g.playerActive()) {
      const pd = g.player.pos.distanceTo(p);
      if (pd < r + 3) {
        const f = 1 - pd / (r + 3);
        g.player.damage(85 * f * f + 10 * f, 'meteor');
        const dx = g.player.pos.x - p.x, dz = g.player.pos.z - p.z, l = Math.hypot(dx, dz) + 0.01;
        g.player.ext.x += (dx / l) * f * 14; g.player.ext.z += (dz / l) * f * 14;
        g.player.vel.y += 6 * f;
      }
    }
  }

  end() {
    for (const m of this.list) this.g.scene.remove(m.mesh);
    this.list = [];
    this.geo.dispose(); this.mat.dispose(); this.glowMat.dispose();
  }
}

// ------------------------------------------------------------------ LLUVIA ACIDA
class AcidRain extends Base {
  start() {
    this.ct = 2;
    this.diss = [];
  }

  update(dt) {
    super.update(dt);
    const g = this.g, city = g.city;
    g.wantRain(1, 0x9cff5a);
    g.audio.want('rain', 0.85);
    g.audio.want('wind', 0.25);

    if (g.playerActive()) {
      const exposed = !g.player.sheltered();
      g.ui.setExposed(exposed);
      if (exposed) g.player.damage(dt * (8 + 2 * this.intensity), 'acid');
    }

    this.ct -= dt;
    if (this.ct <= 0) {
      this.ct = 0.4 / this.intensity;
      for (let k = 0; k < 25; k++) {
        const b = city.blocks[Math.floor(Math.random() * city.blocks.length)];
        if (!b || b.dead || b.dissolving || b.kind === 'terrain' || b.kind === 'ladder') continue;
        if (b.vehicle && b.vehicle === g.vehicles.driving) continue;
        const t = b.freed ? b.body.translation() : b.p;
        if (!city.exposedUp(t.x, t.y + b.hy + 0.05, t.z, b.collider)) continue;
        b.dissolving = 0;
        city.detach(b);
        b.mesh.traverse((c) => { if (c.isMesh) c.material = city.m.acid; });
        this.diss.push(b);
        break;
      }
    }
    for (let i = this.diss.length - 1; i >= 0; i--) {
      const b = this.diss[i];
      if (b.dead) { this.diss.splice(i, 1); continue; }
      b.dissolving += dt;
      const k = b.dissolving / 3;
      b.mesh.scale.setScalar(Math.max(0.05, 1 - k * 0.85));
      if (Math.random() < 0.5) {
        const t = b.mesh.position;
        g.effects.steam.emit(t.x + rnd(-b.hx, b.hx), t.y + b.hy, t.z + rnd(-b.hz, b.hz), 0, rnd(0.5, 1.5), 0, rnd(1, 2), rnd(1, 2), 0xb4ff7a, 0.5);
      }
      if (k >= 1) { city.remove(b); this.diss.splice(i, 1); }
    }
  }

  end() {
    for (const b of this.diss) this.g.city.remove(b);
    this.diss = [];
    this.g.ui.setExposed(false);
  }
}

// ------------------------------------------------------------------ TSUNAMI
class Tsunami extends Base {
  start() {
    this.axis = Math.random() < 0.5 ? 'x' : 'z';
    this.dir = Math.random() < 0.5 ? 1 : -1;
    this.H = Math.min(15, 7 + this.intensity * 2);
    this.speed = 13 + this.intensity * 1.5;
    this.times = this.intensity > 1.3 ? [7, this.duration * 0.55] : [7];
    this.spawned = 0;
    this.wave = null;
    this.warned = false;
  }

  update(dt) {
    super.update(dt);
    const g = this.g, city = g.city;
    if (!this.wave && this.spawned < this.times.length && this.t >= this.times[this.spawned]) {
      this.wave = { axis: this.axis, dir: this.dir, front: -180, H: this.H * (this.spawned ? 1.12 : 1), speed: this.speed };
      g.water.tsunami = this.wave;
      this.spawned++;
      if (this.spawned > 1) g.ui.banner('¡OTRA OLA!', 'Mantente en lo alto', 'danger', 2.5);
    }
    const w = this.wave;
    g.audio.want('wind', 0.3);
    if (!w) return;
    w.front += w.speed * dt;
    if (w.front > 240) { this.wave = null; g.water.tsunami = null; return; }

    const cp = g.playerActive() ? g.player.pos : g.camera.position;
    const ps = (w.axis === 'x' ? cp.x : cp.z) * w.dir;
    const gap = Math.abs(w.front - ps);
    g.audio.want('water', Math.max(0.15, 1 - gap / 110));
    g.addShake(0.15 * Math.max(0, 1 - gap / 40));
    if (w.front > -2) g.water.flood = Math.max(g.water.flood, Math.min(1.0, g.water.flood + dt * 0.3));

    // la zona turbulenta de la ola hace dano
    if (g.playerActive()) {
      const p = g.player;
      const b = w.front - (w.axis === 'x' ? p.pos.x : p.pos.z) * w.dir;
      if (b > -2 && b < 22 && g.water.levelAt(p.pos.x, p.pos.z) > p.pos.y + 0.2) {
        p.damage(dt * 24 * this.intensity, 'tsunami');
        p.oxygen = Math.max(0, p.oxygen - dt * 15);
      }
    }

    for (const b of city.blocks) {
      if (b.freed || b.dead || b.kind === 'terrain' || b.kind === 'ladder') continue;
      const s = (w.axis === 'x' ? b.p.x : b.p.z) * w.dir;
      const bb = w.front - s;
      if (bb < -1 || bb > 6) continue;
      const h = g.water.levelAt(b.p.x, b.p.z);
      if (h < b.p.y - b.hy + 0.3) continue;
      if (b.kind === 'car' || b.kind === 'tree' || b.kind === 'prop') { city.free(b, false); continue; }
      if (b.floor === 0 && b.kind === 'wall' && Math.random() < dt * 1.2 * (w.H / 10)) city.free(b, false);
    }
  }

  end() {
    this.g.water.tsunami = null;
  }
}

const CLASSES = { tornado: Tornado, earthquake: Earthquake, flood: Flood, meteors: Meteors, acid: AcidRain, tsunami: Tsunami };

export function createDisaster(id, g, intensity, duration) {
  return new CLASSES[id](id, g, intensity, duration);
}
createDisaster.ids = Object.keys(CLASSES);
