import * as THREE from 'three';

// Grilla de construccion: celdas de 4 m y niveles de 3.2 m (igual que los pisos de la ciudad)
const S = 4;
const LH = 3.2;
const TH = 0.24;
const COST = 10;
const START_MATS = 300;
const MAX_MATS = 999;
const MAX_LEVEL = 11;
const LIMIT = 64;
const RAMP_ANG = Math.atan2(LH, S);
const RAMP_LEN = Math.hypot(S, LH);
// direcciones en orden de giro: +x, +z, -x, -z
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
export const PIECES = ['wall', 'floor', 'ramp'];
const HITS = { tree: 3, prop: 2, car: 4, wall: 4, slab: 4, roof: 3, built: 3, debris: 2 };
const GAIN = { tree: 12, prop: 6, car: 10, wall: 6, slab: 6, roof: 6, built: 0, debris: 5 };
const CHIP = { tree: 0x6b4a2a, built: 0xa5733f, wall: 0xb5aea0, slab: 0x9a9890, roof: 0x8a3b2c, prop: 0x80868c, debris: 0x8a8070 };
const SOUND = { tree: 'wood', built: 'wood', prop: 'metal', car: 'metal', wall: 'stone', slab: 'stone', roof: 'wood', debris: 'stone' };

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _e = new THREE.Euler();
const IDENT = new THREE.Quaternion();
const QY90 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
const rnd = (a, b) => a + Math.random() * (b - a);
const easeOutBack = (k) => 1 + 2.70158 * Math.pow(k - 1, 3) + 1.70158 * Math.pow(k - 1, 2);

function ghostMaterial(grid) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(0x58c8ff) }, uTime: { value: 0 }, uGrid: { value: grid } },
    vertexShader: /* glsl */`
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uTime; uniform vec2 uGrid;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vec2 g = abs(fract(vUv * uGrid) - 0.5);
        float grid = smoothstep(0.43, 0.5, max(g.x, g.y));
        vec2 e = abs(vUv - 0.5) * 2.0;
        float edge = smoothstep(0.93, 1.0, max(e.x, e.y));
        float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
        float scan = smoothstep(0.42, 0.5, abs(fract(vUv.y * 1.2 - uTime * 0.5) - 0.5));
        float a = 0.14 + grid * 0.35 + edge * 0.75 + fres * 0.25 + scan * 0.22;
        gl_FragColor = vec4(uColor * (1.0 + edge * 0.6 + scan * 0.6), a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export class Builder {
  constructor(game) {
    this.g = game;
    const R = game.R;
    this.pieces = new Map();
    this.links = new Map();
    this.mats = START_MATS;
    this.mode = 'pick';
    this.piece = 'wall';
    this.rot = 0;
    this.dirty = false;
    this.anims = [];
    this.target = null;
    this.lastKey = null;
    this.nextPlace = 0;
    this.swingT = 0;
    this.hitAt = 0;
    this.equip = 1;
    this.ray = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });
    this.notLadder = (c) => {
      const b = game.city.byHandle.get(c.handle);
      return !b || b.kind !== 'ladder';
    };

    const tex = game.tex;
    this.geos = {
      wall: new THREE.BoxGeometry(S, LH, TH),
      floor: new THREE.BoxGeometry(S, TH, S),
      ramp: new THREE.BoxGeometry(RAMP_LEN, TH, S),
    };
    this.half = { wall: [S / 2, LH / 2, TH / 2], floor: [S / 2, TH / 2, S / 2], ramp: [RAMP_LEN / 2, TH / 2, S / 2] };
    this.materials = {
      wall: new THREE.MeshStandardMaterial({ map: tex.woodWall, roughness: 0.85 }),
      floor: new THREE.MeshStandardMaterial({ map: tex.woodFloor, roughness: 0.85 }),
      ramp: new THREE.MeshStandardMaterial({ map: tex.woodRamp, roughness: 0.85 }),
    };
    // formas para consultas de fisica (exacta un poco reducida, y ampliada para detectar apoyos)
    this.shapes = {}; this.shapesBig = {};
    for (const k of PIECES) {
      const [hx, hy, hz] = this.half[k];
      this.shapes[k] = new R.Cuboid(hx - 0.03, hy - 0.02, hz - 0.03);
      this.shapesBig[k] = new R.Cuboid(hx + 0.07, hy + 0.07, hz + 0.07);
    }
    this.rampQuats = [0, 1, 2, 3].map((d) => {
      const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -d * Math.PI / 2);
      const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), RAMP_ANG);
      return yaw.multiply(tilt);
    });

    // hologramas de vista previa
    this.ghost = new THREE.Group();
    this.ghost.visible = false;
    this.ghost.renderOrder = 5;
    this.ghostParts = {};
    const grids = { wall: new THREE.Vector2(4, 3.2), floor: new THREE.Vector2(4, 4), ramp: new THREE.Vector2(5, 4) };
    for (const k of PIECES) {
      const mat = ghostMaterial(grids[k]);
      const mesh = new THREE.Mesh(this.geos[k], mat);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(this.geos[k]), new THREE.LineBasicMaterial({ color: 0x9fe3ff, transparent: true, opacity: 0.95, depthWrite: false }));
      const part = new THREE.Group();
      part.add(mesh, edges);
      part.visible = false;
      this.ghost.add(part);
      this.ghostParts[k] = { part, mat, edges };
    }
    game.scene.add(this.ghost);

    this.makeViewModel();
  }

  // ---------- estado ----------
  reset() {
    this.pieces.clear();
    this.links.clear();
    this.anims = [];
    this.dirty = false;
    this.target = null;
    this.lastKey = null;
  }

  newGame() {
    this.reset();
    this.mats = START_MATS;
    this.mode = 'pick';
    this.piece = 'wall';
    this.rot = 0;
    this.equip = 1;
  }

  addMats(n) {
    const before = this.mats;
    this.mats = Math.max(0, Math.min(MAX_MATS, this.mats + n));
    if (this.mats !== before) this.g.ui.matsChanged(this.mats - before);
  }

  canAct() {
    const g = this.g;
    return g.state === 'playing' && g.player.alive && !g.player.driving;
  }

  toggle() {
    this.mode = this.mode === 'build' ? 'pick' : 'build';
    this.g.audio.click();
  }

  select(piece) {
    if (this.mode === 'build' && this.piece === piece) { this.mode = 'pick'; this.g.audio.click(); return; }
    this.piece = piece;
    this.mode = 'build';
    this.g.audio.click();
  }

  cycle(dir) {
    const i = PIECES.indexOf(this.piece);
    this.piece = PIECES[(i + (dir > 0 ? 1 : 2)) % 3];
    this.mode = 'build';
    this.g.audio.click();
  }

  rotate() {
    if (this.mode !== 'build') return;
    this.rot = (this.rot + 1) % 4;
    this.g.audio.click();
  }

  primary() {
    if (!this.canAct()) return;
    if (this.mode === 'build') this.place();
    else this.swing();
  }

  // ---------- grilla ----------
  mk(type, i, k, j, extra) {
    const t = { type, i, k, j, ok: false, reason: '', lift: 0, supports: [] };
    if (type === 'floor') {
      t.key = `f:${i}:${k}:${j}`;
      t.pos = new THREE.Vector3(i * S + S / 2, k * LH, j * S + S / 2);
      t.quat = IDENT;
      t.conn = [`ex:${i}:${k}:${j}`, `ex:${i}:${k}:${j + 1}`, `ez:${i}:${k}:${j}`, `ez:${i + 1}:${k}:${j}`];
    } else if (type === 'wall') {
      t.axis = extra;
      if (extra === 'x') {
        t.key = `wx:${i}:${k}:${j}`;
        t.pos = new THREE.Vector3(i * S + S / 2, k * LH + LH / 2, j * S);
        t.quat = IDENT;
        t.conn = [`ex:${i}:${k}:${j}`, `ex:${i}:${k + 1}:${j}`, `vy:${i}:${k}:${j}`, `vy:${i + 1}:${k}:${j}`];
      } else {
        t.key = `wz:${i}:${k}:${j}`;
        t.pos = new THREE.Vector3(i * S, k * LH + LH / 2, j * S + S / 2);
        t.quat = QY90;
        t.conn = [`ez:${i}:${k}:${j}`, `ez:${i}:${k + 1}:${j}`, `vy:${i}:${k}:${j}`, `vy:${i}:${k}:${j + 1}`];
      }
    } else {
      const d = extra;
      t.dir = d;
      t.key = `r:${i}:${k}:${j}`;
      t.pos = new THREE.Vector3(i * S + S / 2, k * LH + LH / 2, j * S + S / 2);
      t.quat = this.rampQuats[d];
      if (d === 0) t.conn = [`ez:${i}:${k}:${j}`, `ez:${i + 1}:${k + 1}:${j}`];
      else if (d === 2) t.conn = [`ez:${i + 1}:${k}:${j}`, `ez:${i}:${k + 1}:${j}`];
      else if (d === 1) t.conn = [`ex:${i}:${k}:${j}`, `ex:${i}:${k + 1}:${j + 1}`];
      else t.conn = [`ex:${i}:${k}:${j + 1}`, `ex:${i}:${k + 1}:${j}`];
    }
    t.half = this.half[type];
    return t;
  }

  rampY(r, x, z) {
    let u;
    if (r.dir === 0) u = (x - r.i * S) / S;
    else if (r.dir === 2) u = (r.i * S + S - x) / S;
    else if (r.dir === 1) u = (z - r.j * S) / S;
    else u = (r.j * S + S - z) / S;
    return r.k * LH + Math.max(0, Math.min(1, u)) * LH + TH / 2 / Math.cos(RAMP_ANG);
  }

  currentRamp() {
    const p = this.g.player;
    const feet = p.pos.y - 0.85;
    const i = Math.floor(p.pos.x / S), j = Math.floor(p.pos.z / S);
    const k0 = Math.floor(feet / LH);
    for (const k of [k0, k0 - 1]) {
      const b = this.pieces.get(`r:${i}:${k}:${j}`);
      if (!b) continue;
      if (Math.abs(feet - this.rampY(b.piece, p.pos.x, p.pos.z)) < 0.7) return b.piece;
    }
    return null;
  }

  computeTarget(type) {
    const p = this.g.player;
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    const face = Math.abs(fx) > Math.abs(fz) ? (fx > 0 ? 0 : 2) : (fz > 0 ? 1 : 3);
    const pi = Math.floor(p.pos.x / S), pj = Math.floor(p.pos.z / S);
    const feet = p.pos.y - 0.85;
    const ramp = this.currentRamp();
    let lvl = Math.max(0, Math.floor((feet + 1.0) / LH));
    if (ramp) lvl = ramp.k + (feet - ramp.k * LH > LH * 0.5 ? 1 : 0);
    const up = p.pitch > 0.6, down = p.pitch < -0.75;

    if (type === 'floor') {
      if (up) return this.mk('floor', pi, lvl + 1, pj);
      const k = ramp ? ramp.k + 1 : lvl;
      if (down) return this.mk('floor', pi, k, pj);
      return this.mk('floor', Math.floor((p.pos.x + fx * 3) / S), k, Math.floor((p.pos.z + fz * 3) / S));
    }
    if (type === 'wall') {
      const k = up ? lvl + 1 : lvl;
      const tx = p.pos.x + fx * 2.6, tz = p.pos.z + fz * 2.6;
      if (face === 0 || face === 2) {
        const dx = DIRS[face][0];
        let li = Math.round(tx / S);
        if ((li * S - p.pos.x) * dx < 0.5) li += dx;
        return this.mk('wall', li, k, Math.floor(tz / S), 'z');
      }
      const dz = DIRS[face][1];
      let lj = Math.round(tz / S);
      if ((lj * S - p.pos.z) * dz < 0.5) lj += dz;
      return this.mk('wall', Math.floor(tx / S), k, lj, 'x');
    }
    const rdir = (face + this.rot) % 4;
    if (ramp && ramp.dir === rdir) {
      const D = DIRS[rdir];
      return this.mk('ramp', ramp.i + D[0], ramp.k + 1, ramp.j + D[1], rdir);
    }
    return this.mk('ramp', Math.floor((p.pos.x + fx * 2.8) / S), lvl, Math.floor((p.pos.z + fz * 2.8) / S), rdir);
  }

  hitsPlayer(t) {
    const pc = this.g.player.collider;
    let hit = false;
    this.g.physics.intersectionsWithShape(t.pos, t.quat, this.shapes[t.type], () => { hit = true; return false; },
      undefined, undefined, undefined, undefined, (c) => c.handle === pc.handle);
    return hit;
  }

  findSupports(t) {
    const city = this.g.city, pc = this.g.player.collider;
    const out = [];
    this.g.physics.intersectionsWithShape(t.pos, t.quat, this.shapesBig[t.type], (c) => {
      if (c.handle === pc.handle) return true;
      const b = city.byHandle.get(c.handle);
      if (!b) { if (!out.includes('static')) out.push('static'); }
      else if (!b.freed && !b.dead && b.kind !== 'built' && b.kind !== 'ladder') out.push(b);
      return true;
    });
    return out;
  }

  evaluate(t) {
    if (this.mats < COST) { t.reason = 'Sin madera: pica árboles, autos o escombros'; return t; }
    if (t.k < 0 || t.k > MAX_LEVEL || Math.abs(t.pos.x) > LIMIT || Math.abs(t.pos.z) > LIMIT) { t.reason = 'Fuera del área de construcción'; return t; }
    if (this.pieces.has(t.key)) { t.reason = 'Ya hay una pieza ahí'; return t; }
    if (this.hitsPlayer(t)) {
      if (t.type === 'wall') { t.reason = 'Estás en el medio'; return t; }
      const p = this.g.player;
      const top = t.type === 'floor' ? t.pos.y + TH / 2 : this.rampY(t, p.pos.x, p.pos.z);
      const lift = top + 0.9 - p.pos.y;
      if (lift > 2.4) { t.reason = 'Estás en el medio'; return t; }
      t.lift = Math.max(0, lift);
    }
    t.supports = this.findSupports(t);
    const linked = t.conn.some((c) => (this.links.get(c)?.size ?? 0) > 0);
    if (!t.supports.length && !linked) { t.reason = 'Necesita apoyo: únela al suelo o a otra pieza'; return t; }
    t.ok = true;
    return t;
  }

  // ---------- colocar ----------
  place() {
    const t = this.target;
    if (!t || !t.ok) { this.g.audio.deny(); return false; }
    const g = this.g, city = g.city;
    const mesh = new THREE.Mesh(this.geos[t.type], this.materials[t.type]);
    const [hx, hy, hz] = t.half;
    const b = city.addBlock({ x: t.pos.x, y: t.pos.y, z: t.pos.z, hx, hy, hz, quat: t.quat, mesh, kind: 'built', density: 0.7 });
    b.piece = { type: t.type, key: t.key, i: t.i, k: t.k, j: t.j, dir: t.dir, axis: t.axis, conn: t.conn, supports: t.supports };
    b.hp = HITS.built;
    this.pieces.set(t.key, b);
    for (const c of t.conn) {
      let set = this.links.get(c);
      if (!set) this.links.set(c, (set = new Set()));
      set.add(b);
    }
    this.addMats(-COST);
    if (t.lift > 0) {
      const p = g.player;
      p.teleport({ x: p.pos.x, y: p.pos.y + t.lift + 0.05, z: p.pos.z });
    }
    this.anims.push({ b, t: 0, quat: t.quat.clone() });
    this.lastKey = t.key;
    this.target = null;
    // chispas holograficas + polvo
    for (let n = 0; n < 26; n++) {
      _p.set(rnd(-hx, hx), rnd(-hy, hy), rnd(-hz, hz)).applyQuaternion(t.quat).add(t.pos);
      g.effects.fire.emit(_p.x, _p.y, _p.z, rnd(-1, 1), rnd(0.5, 2.5), rnd(-1, 1), rnd(0.3, 0.6), rnd(0.25, 0.5), 0x66d9ff, 0.9);
    }
    if (t.k === 0) g.effects.dustBurst({ x: t.pos.x, y: 0, z: t.pos.z }, 2.2, 10, 0xb0a594);
    g.audio.build();
    return true;
  }

  // ---------- integridad estructural (como en Fortnite: lo que no toca el suelo se cae) ----------
  onBlockChange(b) {
    if (b.piece && this.pieces.get(b.piece.key) === b) {
      this.pieces.delete(b.piece.key);
      for (const c of b.piece.conn) {
        const set = this.links.get(c);
        if (set) { set.delete(b); if (!set.size) this.links.delete(c); }
      }
    }
    if (this.pieces.size) this.dirty = true;
  }

  checkSupport() {
    this.dirty = false;
    const all = [...this.pieces.values()];
    const seen = new Set();
    const stack = [];
    for (const b of all) {
      if (b.piece.supports.some((s) => s === 'static' || (!s.freed && !s.dead))) { seen.add(b); stack.push(b); }
    }
    while (stack.length) {
      const b = stack.pop();
      for (const c of b.piece.conn) {
        const set = this.links.get(c);
        if (!set) continue;
        for (const o of set) if (!seen.has(o)) { seen.add(o); stack.push(o); }
      }
    }
    const fall = all.filter((b) => !seen.has(b));
    if (!fall.length) return;
    const g = this.g;
    for (const b of fall) {
      g.city.free(b, false);
      const m = b.body.mass();
      b.body.applyImpulse({ x: rnd(-1, 1) * m, y: 0, z: rnd(-1, 1) * m }, true);
      b.body.applyTorqueImpulse?.({ x: rnd(-1, 1) * m, y: 0, z: rnd(-1, 1) * m }, true);
    }
    const c = fall[0].p;
    g.audio.collapse(g.camera.position.distanceTo(c));
    g.effects.dustBurst({ x: c.x, y: c.y, z: c.z }, 3, 30, 0xb0a594);
  }

  // ---------- pico ----------
  swing() {
    if (this.swingT > 0) return;
    this.swingT = 0.42;
    this.hitAt = 0.14;
    this.g.audio.swoosh();
  }

  doHit() {
    const g = this.g, cam = g.camera, city = g.city;
    cam.getWorldDirection(_dir);
    this.ray.origin = { x: cam.position.x, y: cam.position.y, z: cam.position.z };
    this.ray.dir = { x: _dir.x, y: _dir.y, z: _dir.z };
    const hit = g.physics.castRay(this.ray, 3.6, true, undefined, undefined, g.player.collider, undefined, this.notLadder);
    if (!hit) return;
    const pt = _p.copy(cam.position).addScaledVector(_dir, hit.timeOfImpact);
    const b = city.byHandle.get(hit.collider.handle);
    const chips = (color, n = 12) => {
      for (let i = 0; i < n; i++) g.effects.debris.emit(pt.x, pt.y, pt.z, rnd(-3, 3) - _dir.x * 2, rnd(1, 5), rnd(-3, 3) - _dir.z * 2, rnd(0.5, 0.9), rnd(0.15, 0.32), color, 1);
      g.effects.dust.emit(pt.x, pt.y, pt.z, 0, 0.5, 0, 0.8, 0.8, 0xb8b0a0, 0.4);
    };
    g.addShake(0.05);
    if (!b || b.kind === 'terrain' || b.kind === 'ladder' || (b.vehicle && b.vehicle === g.vehicles.driving)) {
      chips(0x8a8a80, 6);
      g.audio.hit('stone');
      return;
    }
    const kind = b.freed && b.kind !== 'built' ? 'debris' : b.kind;
    if (b.hp === undefined) b.hp = HITS[kind] ?? 2;
    b.hp -= 1;
    chips(kind === 'car' ? (b.color ?? 0x888888) : CHIP[kind] ?? 0x888888);
    g.audio.hit(SOUND[kind] || 'stone');
    const gain = GAIN[kind] ?? 0;
    if (gain) { this.addMats(gain); g.audio.pickup(); }
    if (b.hp > 0) return;
    if (kind === 'built' || kind === 'debris') {
      for (let i = 0; i < 20; i++) g.effects.debris.emit(b.p.x + rnd(-1, 1), (b.freed ? b.body.translation().y : b.p.y) + rnd(-1, 1), b.p.z + rnd(-1, 1), rnd(-4, 4), rnd(2, 6), rnd(-4, 4), rnd(0.6, 1.1), rnd(0.2, 0.4), kind === 'built' ? 0xa5733f : 0x8a8070, 1);
      city.remove(b);
    } else {
      city.free(b, false);
      b.hp = HITS.debris;
      const m = b.body.mass();
      b.body.applyImpulse({ x: _dir.x * m * 4, y: m * 1.5, z: _dir.z * m * 4 }, true);
    }
  }

  // ---------- modelo en primera persona (pico) ----------
  makeViewModel() {
    this.vmScene = new THREE.Scene();
    this.vmCam = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.01, 10);
    this.vmHemi = new THREE.HemisphereLight(0xdfefff, 0x4a3a2a, 1.2);
    this.vmSun = new THREE.DirectionalLight(0xfff0d8, 1.6);
    this.vmSun.position.set(1, 2, 1.5);
    this.vmScene.add(this.vmHemi, this.vmSun);

    const handleMat = new THREE.MeshStandardMaterial({ color: 0x7a4b25, roughness: 0.8 });
    const gripMat = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.9 });
    const metal = new THREE.MeshStandardMaterial({ color: 0xc9d4de, roughness: 0.38, metalness: 0.3 });
    const accent = new THREE.MeshStandardMaterial({ color: 0x3fa7ff, roughness: 0.4, metalness: 0.3, emissive: 0x0a3a66, emissiveIntensity: 0.8 });
    const pick = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.9, 10), handleMat);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.26, 10), gripMat);
    grip.position.y = -0.3;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.09, 10), accent);
    collar.position.y = 0.38;
    const head = new THREE.Group();
    head.position.y = 0.44;
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.11), metal);
    const prong = new THREE.ConeGeometry(0.05, 0.42, 8);
    const p1 = new THREE.Mesh(prong, metal); p1.rotation.z = -Math.PI / 2 - 0.25; p1.position.set(0.22, -0.03, 0);
    const p2 = new THREE.Mesh(prong, metal); p2.rotation.z = Math.PI / 2 + 0.25; p2.position.set(-0.22, -0.03, 0);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.035), accent); gem.position.z = 0.06;
    head.add(core, p1, p2, gem);
    pick.add(handle, grip, collar, head);
    pick.scale.setScalar(0.85);
    this.pick = pick;
    this.vmScene.add(pick);
  }

  resize() {
    this.vmCam.aspect = innerWidth / innerHeight;
    this.vmCam.updateProjectionMatrix();
  }

  updateViewModel(dt) {
    const g = this.g, p = g.player;
    const target = this.mode === 'pick' ? 1 : 0;
    this.equip += (target - this.equip) * Math.min(1, dt * 10);
    const s = this.swingT > 0 ? 1 - this.swingT / 0.42 : 0;
    let rx = 0, py = 0, pz = 0;
    if (s > 0) {
      if (s < 0.3) { const k = s / 0.3; rx = 0.7 * k; py = 0.05 * k; }
      else if (s < 0.55) { const k = (s - 0.3) / 0.25; rx = 0.7 - 1.9 * k; pz = -0.18 * k; py = 0.05 - 0.12 * k; }
      else { const k = (s - 0.55) / 0.45; const e = 1 - (1 - k) * (1 - k); rx = -1.2 * (1 - e); pz = -0.18 * (1 - e); py = -0.07 * (1 - e); }
    }
    const walking = p.grounded && (g.input.key('KeyW') || g.input.key('KeyA') || g.input.key('KeyS') || g.input.key('KeyD'));
    const bx = walking ? Math.sin(p.bob) * 0.015 : 0;
    const by = walking ? Math.abs(Math.cos(p.bob)) * 0.02 : Math.sin(g.time * 2) * 0.006;
    this.pick.position.set(0.47 + bx, -0.5 + by + py - (1 - this.equip) * 0.7, -0.8 + pz);
    this.pick.rotation.set(0.25 + rx, -0.95, 0.3);
    const a = g.atmo.cur;
    this.vmHemi.intensity = 0.4 + a.hemi * 0.9;
    this.vmSun.intensity = 0.4 + a.sun * 0.5;
  }

  renderViewModel(renderer) {
    if (!this.showVM || this.equip < 0.02) return;
    const ac = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.vmScene, this.vmCam);
    renderer.autoClear = ac;
  }

  // ---------- por cuadro ----------
  update(dt) {
    const g = this.g;
    const act = this.canAct();
    this.showVM = act || (g.state === 'paused' && g.player.alive && !g.player.driving);

    if (this.swingT > 0) {
      this.swingT -= dt;
      if (this.hitAt > 0) { this.hitAt -= dt; if (this.hitAt <= 0 && act) this.doHit(); }
    }
    if (this.showVM) this.updateViewModel(dt);

    // animacion de aparicion de piezas
    for (let n = this.anims.length - 1; n >= 0; n--) {
      const a = this.anims[n];
      a.t += dt;
      const k = Math.min(1, a.t / 0.22);
      const b = a.b;
      if (b.dead || b.freed || !b.batch) { this.anims.splice(n, 1); continue; }
      const sc = k >= 1 ? 1 : 0.55 + 0.45 * easeOutBack(k);
      b.batch.setMatrixAt(b.inst, _m.compose(b.p, a.quat, _s.set(sc, sc, sc)));
      if (k >= 1) this.anims.splice(n, 1);
    }

    if (this.dirty) this.checkSupport();

    // vista previa
    const show = act && this.mode === 'build';
    this.ghost.visible = show;
    if (!show) { this.target = null; return; }
    const t = this.evaluate(this.computeTarget(this.piece));
    this.target = t;
    for (const k of PIECES) this.ghostParts[k].part.visible = k === t.type;
    const gp = this.ghostParts[t.type];
    gp.part.position.copy(t.pos);
    gp.part.quaternion.copy(t.quat);
    gp.mat.uniforms.uTime.value = g.time;
    gp.mat.uniforms.uColor.value.set(t.ok ? 0x58c8ff : 0xff4d4d);
    gp.edges.material.color.set(t.ok ? 0x9fe3ff : 0xff9a9a);

    // construccion rapida manteniendo el clic (para subir rampas corriendo)
    if (g.input.key('Mouse0') && t.ok && t.key !== this.lastKey && g.time >= this.nextPlace) {
      if (this.place()) this.nextPlace = g.time + 0.12;
    }
  }
}
