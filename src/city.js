import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boxGeo } from './textures.js';

export const FLOOR_H = 3.2;
const T = 0.3;
const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _rq = new THREE.Quaternion();
const rnd = (a, b) => a + Math.random() * (b - a);
const snap = (v) => Math.round(v * 2) / 2;
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const ROAD_LINES = [-60, -30, 0, 30, 60];

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function planeUV(w, h, tu, tv) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / tu, uv.getY(i) * h / tv);
  return g;
}

export class City {
  constructor(game) {
    this.g = game;
    this.R = game.R;
    this.world = game.physics;
    this.root = new THREE.Group();
    this.decor = new THREE.Group();
    this.batchRoot = new THREE.Group();
    game.scene.add(this.root, this.decor, this.batchRoot);
    this.batches = new Map();
    this.propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.15, flatShading: true });
    this.propCache = { trees: [], cars: new Map(), lamp: null, bench: null };
    this.blocks = [];
    this.active = [];
    this.buildings = [];
    this.ladders = [];
    this.spawns = [];
    this.byHandle = new Map();
    this._q = new THREE.Quaternion();
    this.ladderGeos = new Map();
    this.ray = new this.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
    this.makeMaterials();
    this.makeGeos();
    this.buildStatic();
  }

  makeMaterials() {
    const t = this.g.tex;
    const std = (o) => new THREE.MeshStandardMaterial(o);
    this.m = {
      walls: t.facades.map((map) => std({ map, roughness: 0.88 })),
      slab: std({ map: t.concrete, roughness: 0.95 }),
      roofs: [std({ color: 0x8a3b2c, roughness: 0.8, flatShading: true }), std({ color: 0x474c56, roughness: 0.8, flatShading: true }), std({ color: 0x6b4a32, roughness: 0.85, flatShading: true }), std({ color: 0x2f5d6b, roughness: 0.8, flatShading: true })],
      rock: std({ map: t.rock, roughness: 1 }),
      grass: std({ map: t.grass, roughness: 1 }),
      bark: std({ map: t.bark, roughness: 1 }),
      leaves: [std({ color: 0x3f7a2e, roughness: 0.9, flatShading: true }), std({ color: 0x5a8f34, roughness: 0.9, flatShading: true }), std({ color: 0x2f6b3a, roughness: 0.9, flatShading: true })],
      cars: [0xc0392b, 0x2e86de, 0xf1c40f, 0xecf0f1, 0x27ae60, 0x2c3e50, 0xe67e22, 0x8e44ad].map((c) => std({ color: c, roughness: 0.35, metalness: 0.45 })),
      glass: std({ color: 0x1c2a36, roughness: 0.15, metalness: 0.6 }),
      tire: std({ color: 0x151515, roughness: 0.9 }),
      metal: std({ color: 0x6d7378, roughness: 0.5, metalness: 0.7 }),
      lampHead: std({ color: 0xfff3c4, emissive: 0xffe9a8, emissiveIntensity: 0.6 }),
      wood: std({ color: 0x7a5532, roughness: 0.9 }),
      ladder: std({ color: 0xe0a91c, roughness: 0.45, metalness: 0.5 }),
      acid: std({ color: 0x8bd13a, emissive: 0x4f9a10, emissiveIntensity: 0.9, roughness: 0.6 }),
      sidewalk: std({ map: t.sidewalk, roughness: 1 }),
      asphalt: std({ map: t.asphalt, roughness: 0.95 }),
      road: std({ map: t.road, roughness: 0.95 }),
      ac: std({ color: 0xb8bcc0, roughness: 0.6, metalness: 0.3 }),
    };
  }

  makeGeos() {
    this.geo = {
      trunk: new THREE.CylinderGeometry(0.18, 0.26, 1, 7),
      cone: new THREE.ConeGeometry(1, 1, 7),
      ico: new THREE.IcosahedronGeometry(1, 0),
      carBody: new THREE.BoxGeometry(4, 0.75, 1.9),
      carCabin: new THREE.BoxGeometry(2.2, 0.62, 1.7),
      carRoof: new THREE.BoxGeometry(2.0, 0.08, 1.74),
      wheel: new THREE.CylinderGeometry(0.36, 0.36, 0.28, 12).rotateX(Math.PI / 2),
      pole: new THREE.CylinderGeometry(0.08, 0.11, 5.4, 6),
      arm: new THREE.BoxGeometry(1.2, 0.08, 0.08),
      head: new THREE.BoxGeometry(0.55, 0.15, 0.3),
      tank: new THREE.CylinderGeometry(0.9, 0.9, 1.6, 12),
    };
  }

  box(w, h, d, mat, tu = 3, tv = FLOOR_H) {
    return new THREE.Mesh(boxGeo(w, h, d, tu, tv), mat);
  }

  // ---------- escenario fijo (una sola vez) ----------
  buildStatic() {
    const R = this.R, scene = this.g.scene;
    const gt = this.g.tex.grass.clone();
    gt.needsUpdate = true;
    gt.repeat.set(170, 170);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(800, 800).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: gt, roughness: 1 }));
    ground.receiveShadow = true;
    scene.add(ground);
    // El suelo va en baldosas: con una sola caja gigante el controlador del personaje
    // de Rapier a veces no detecta el suelo y el jugador se hunde (comprobado en pruebas).
    const tile = (cx, cz, h) => this.world.createCollider(R.ColliderDesc.cuboid(h, 1, h).setTranslation(cx, -1, cz).setFriction(1));
    for (let x = -100; x < 100; x += 20) for (let z = -100; z < 100; z += 20) tile(x + 10, z + 10, 10);
    for (let x = -180; x < 180; x += 40) {
      for (let z = -180; z < 180; z += 40) {
        if (x >= -100 && x < 100 && z >= -100 && z < 100) continue;
        tile(x + 20, z + 20, 20);
      }
    }

    // calles: todo fusionado en 2 mallas (menos draw calls)
    const L = 132;
    const place = (geo, rx, rz, x, y, z) => geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)).setPosition(x, y, z));
    const roads = [], squares = [];
    for (const c of ROAD_LINES) {
      roads.push(place(planeUV(8, L, 8, 16), -Math.PI / 2, 0, c, 0.02, 0));
      roads.push(place(planeUV(8, L, 8, 16), -Math.PI / 2, Math.PI / 2, 0, 0.025, c));
      for (const c2 of ROAD_LINES) squares.push(place(planeUV(8, 8, 8, 8), -Math.PI / 2, 0, c, 0.03, c2));
    }
    const roadMesh = new THREE.Mesh(mergeGeometries(roads), this.m.road);
    const sqMesh = new THREE.Mesh(mergeGeometries(squares), this.m.asphalt);
    roadMesh.receiveShadow = sqMesh.receiveShadow = true;
    scene.add(roadMesh, sqMesh);

    // limites del mapa
    const E = 66.5;
    for (const [x, z, hx, hz] of [[E, 0, 0.5, E], [-E, 0, 0.5, E], [0, E, E, 0.5], [0, -E, E, 0.5]]) {
      // muro invisible en tramos de 20 m (mismo motivo que las baldosas del suelo)
      for (let s = -70; s < 70; s += 20) {
        if (hx > hz) this.world.createCollider(R.ColliderDesc.cuboid(10, 40, hz).setTranslation(s + 10, 40, z));
        else this.world.createCollider(R.ColliderDesc.cuboid(hx, 40, 10).setTranslation(x, 40, s + 10));
      }
      const wall = new THREE.Mesh(boxGeo(hx * 2, 0.9, hz * 2, 2, 2), this.m.slab);
      wall.position.set(x, 0.45, z); wall.castShadow = wall.receiveShadow = true;
      scene.add(wall);
    }

    // montanas lejanas
    const mts = [];
    for (let i = 0; i < 42; i++) {
      const a = (i / 42) * Math.PI * 2 + Math.random() * 0.1;
      const r = rnd(270, 390), h = rnd(40, 120);
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(Math.cos(a) * r, h / 2 - 2, Math.sin(a) * r),
        new THREE.Quaternion().setFromAxisAngle(UP, Math.random() * 6),
        new THREE.Vector3(rnd(50, 110), h, rnd(50, 110)),
      );
      mts.push(new THREE.ConeGeometry(1, 1, 6).applyMatrix4(m));
    }
    scene.add(new THREE.Mesh(mergeGeometries(mts), new THREE.MeshLambertMaterial({ color: 0x5c7052, flatShading: true })));
  }

  // ---------- batching: muchos bloques estaticos = 1 draw call por material ----------
  getBatch(mat) {
    let bt = this.batches.get(mat);
    if (!bt) {
      const big = mat === this.propMat || this.m.walls.includes(mat) || mat === this.m.slab;
      const mesh = new THREE.BatchedMesh(2500, big ? 70000 : 30000, big ? 140000 : 60000, mat);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.sortObjects = false;
      mesh.frustumCulled = false; // las instancias se mueven; el culling va por instancia
      this.batchRoot.add(mesh);
      bt = { mesh, geos: new Map() };
      this.batches.set(mat, bt);
    }
    return bt;
  }

  // saca un bloque del batch para que pueda moverse libremente
  detach(b) {
    if (b.batch) {
      b.batch.setVisibleAt(b.inst, false);
      b.batch = null;
      if (b.freed) {
        const t = b.body.translation(), r = b.body.rotation();
        b.mesh.position.set(t.x, t.y, t.z);
        b.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      }
      b.mesh.castShadow = b.mesh.receiveShadow = true;
      this.root.add(b.mesh);
    }
    b.mesh.matrixAutoUpdate = true;
  }

  colored(geo, hex) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (g.attributes.uv) g.deleteAttribute('uv');
    const c = new THREE.Color(hex);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  }

  part(geo, hex, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, ry = 0) {
    const g = this.colored(geo, hex);
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, ry), new THREE.Vector3(sx, sy, sz)));
    return g;
  }

  // ---------- bloques fisicos ----------
  addBlock(o) {
    const R = this.R;
    const desc = R.RigidBodyDesc.fixed().setTranslation(o.x, o.y, o.z);
    let q = null;
    if (o.quat) q = this._q.copy(o.quat);
    else if (o.rotY) q = this._q.setFromAxisAngle(UP, o.rotY);
    if (q) desc.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    const body = this.world.createRigidBody(desc);
    const cd = o.collider || R.ColliderDesc.cuboid(o.hx, o.hy, o.hz);
    cd.setDensity(o.density ?? 1).setFriction(0.7).setRestitution(0.05);
    const collider = this.world.createCollider(cd, body);
    const mesh = o.mesh;
    mesh.position.set(o.x, o.y, o.z);
    if (q) mesh.quaternion.copy(q); else mesh.quaternion.identity();
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    let batch = null, inst = -1;
    if (mesh.isMesh && !Array.isArray(mesh.material) && mesh.children.length === 0) {
      try {
        const bt = this.getBatch(mesh.material);
        let gid = bt.geos.get(mesh.geometry);
        if (gid === undefined) { gid = bt.mesh.addGeometry(mesh.geometry); bt.geos.set(mesh.geometry, gid); }
        inst = bt.mesh.addInstance(gid);
        bt.mesh.setMatrixAt(inst, mesh.matrix);
        batch = bt.mesh;
      } catch (e) {
        console.warn('Batch lleno, se usa malla suelta:', e.message);
      }
    }
    if (!batch) {
      mesh.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
      this.root.add(mesh);
    }
    const b = {
      batch, inst,
      body, collider, mesh,
      kind: o.kind || 'wall',
      building: o.building || null,
      floor: o.floor ?? 0,
      freed: false, dead: false,
      hx: o.hx, hy: o.hy, hz: o.hz,
      rad: Math.hypot(o.hx, o.hy, o.hz),
      p: new THREE.Vector3(o.x, o.y, o.z),
      hitT: 0,
    };
    this.byHandle.set(collider.handle, b);
    this.blocks.push(b);
    if (b.building) b.building.blocks.push(b);
    return b;
  }

  free(b, cascade = true) {
    if (b.freed || b.dead || b.kind === 'terrain') return 0;
    b.freed = true;
    b.body.setBodyType(this.R.RigidBodyType.Dynamic, true);
    if (!b.batch) this.detach(b);
    this.active.push(b);
    let n = 1;
    if (cascade && b.building) {
      for (const o of b.building.blocks) if (!o.freed && o.floor > b.floor) n += this.free(o, false);
      if (b.floor === 0) b.building.down = true;
    }
    this.g.builder?.onBlockChange(b);
    return n;
  }

  freeFloor(bld, f) {
    let n = 0;
    for (const o of bld.blocks) if (!o.freed && o.floor >= f) n += this.free(o, false);
    if (f === 0) bld.down = true;
    return n;
  }

  remove(b) {
    if (b.dead) return;
    if (b.vehicle) this.g.vehicles?.onRemoved(b);
    b.dead = true;
    this.byHandle.delete(b.collider.handle);
    this.world.removeRigidBody(b.body);
    if (b.batch) { b.batch.setVisibleAt(b.inst, false); b.batch = null; }
    else this.root.remove(b.mesh);
    this.g.builder?.onBlockChange(b);
  }

  clear() {
    this.g.vehicles?.clear();
    this.g.builder?.reset();
    for (const b of this.blocks) if (!b.dead) this.world.removeRigidBody(b.body);
    this.root.clear();
    for (const bt of this.batches.values()) bt.mesh.dispose();
    this.batchRoot.clear();
    this.batches.clear();
    for (const c of this.decor.children) if (c.geometry && c.userData.own) c.geometry.dispose();
    this.decor.clear();
    this.blocks = []; this.active = []; this.buildings = []; this.ladders = []; this.spawns = [];
    this.byHandle.clear();
  }

  sync() {
    let dead = 0;
    for (const b of this.active) {
      if (b.dead) { dead++; continue; }
      const t = b.body.translation();
      if (t.y < -30 || t.y > 400 || Math.abs(t.x) > 400 || Math.abs(t.z) > 400) { this.remove(b); dead++; continue; }
      const r = b.body.rotation();
      if (b.batch) {
        // sigue dentro del batch: solo se actualiza su matriz (0 draw calls extra)
        _p.set(t.x, t.y, t.z); _rq.set(r.x, r.y, r.z, r.w);
        b.batch.setMatrixAt(b.inst, _m.compose(_p, _rq, ONE));
      } else {
        b.mesh.position.set(t.x, t.y, t.z);
        b.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      }
    }
    if (dead > 40) this.active = this.active.filter((b) => !b.dead);
  }

  // ---------- generacion ----------
  generate() {
    this.clear();
    const lots = [];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) lots.push({ cx: -45 + i * 30, cz: -45 + j * 30 });
    shuffle(lots);
    const types = shuffle(['tower', 'tower', 'tower', 'tower', 'tower', 'tower', 'houses', 'houses', 'houses', 'houses', 'houses', 'park', 'park', 'parking', 'parking']);
    types.unshift('hill');
    lots.forEach((l, i) => this.buildLot(l.cx, l.cz, types[i]));
    this.streetProps();
    for (const c of [-30, 0, 30]) for (const a of [-45, -15, 15, 45]) {
      this.spawns.push({ x: c, z: a, yaw: Math.random() < 0.5 ? 0 : Math.PI });
      this.spawns.push({ x: a, z: c, yaw: Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2 });
    }
  }

  pad(cx, cz, mat) {
    const m = new THREE.Mesh(planeUV(22, 22, 4, 4), mat);
    m.userData.own = true;
    m.rotation.x = -Math.PI / 2;
    m.position.set(cx, 0.015, cz);
    m.receiveShadow = true;
    this.decor.add(m);
  }

  buildLot(cx, cz, type) {
    if (type === 'tower') {
      this.pad(cx, cz, this.m.sidewalk);
      const w = snap(rnd(10, 15)), d = snap(rnd(10, 15));
      const floors = 3 + Math.floor(Math.random() * 4);
      const ox = rnd(-1, 1) * Math.max(0, 8.5 - w / 2), oz = rnd(-1, 1) * Math.max(0, 8.5 - d / 2);
      const doorSide = Math.floor(Math.random() * 4);
      const b = this.building(cx + ox, cz + oz, w, d, floors, doorSide);
      this.rooftop(b);
      let side = Math.floor(Math.random() * 4);
      if (side === doorSide) side = (side + 1) % 4;
      this.buildingLadder(b, side);
    } else if (type === 'houses') {
      this.pad(cx, cz, this.m.sidewalk);
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        if (Math.random() < 0.2) {
          if (Math.random() < 0.5) this.tree(cx + sx * 5.5, cz + sz * 5.5);
          continue;
        }
        const w = snap(rnd(6, 8)), d = snap(rnd(6, 8));
        const floors = Math.random() < 0.6 ? 1 : 2;
        const b = this.building(cx + sx * 5.5, cz + sz * 5.5, w, d, floors, Math.floor(Math.random() * 4));
        this.roof(b);
      }
    } else if (type === 'park') {
      const pts = [];
      for (let k = 0; k < 40 && pts.length < 10; k++) {
        const x = rnd(-9, 9), z = rnd(-9, 9);
        if (pts.every((p) => (p.x - x) ** 2 + (p.z - z) ** 2 > 12)) pts.push({ x, z });
      }
      for (const p of pts) this.tree(cx + p.x, cz + p.z);
      for (let k = 0; k < 3; k++) this.bench(cx + rnd(-7, 7), cz + rnd(-7, 7), Math.random() * Math.PI);
    } else if (type === 'parking') {
      this.pad(cx, cz, this.m.asphalt);
      for (const z of [-5, 5]) for (let x = -8; x <= 8; x += 2.8) if (Math.random() < 0.7) this.car(cx + x, cz + z, Math.PI / 2 + (Math.random() < 0.5 ? 0 : Math.PI));
      this.lamp(cx, cz, 0);
    } else if (type === 'hill') {
      this.hill(cx, cz);
    }
  }

  building(cx, cz, w, d, floors, doorSide) {
    const b = { cx, cz, w, d, floors, blocks: [], down: false, height: floors * FLOOR_H };
    this.buildings.push(b);
    const mat = pick(this.m.walls);
    for (let f = 0; f < floors; f++) {
      const y0 = f * FLOOR_H, wh = FLOOR_H - T, yc = y0 + wh / 2;
      this.wallRow(b, f, cx, yc, cz + d / 2 - T / 2, w, wh, 'x', f === 0 && doorSide === 0, mat);
      this.wallRow(b, f, cx, yc, cz - d / 2 + T / 2, w, wh, 'x', f === 0 && doorSide === 1, mat);
      this.wallRow(b, f, cx + w / 2 - T / 2, yc, cz, d - 2 * T, wh, 'z', f === 0 && doorSide === 2, mat);
      this.wallRow(b, f, cx - w / 2 + T / 2, yc, cz, d - 2 * T, wh, 'z', f === 0 && doorSide === 3, mat);
      const sy = y0 + FLOOR_H - T / 2;
      const nx = w > 9 ? 2 : 1, nz = d > 9 ? 2 : 1;
      const sw = w / nx, sd = d / nz;
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        this.addBlock({
          x: cx - w / 2 + sw * (i + 0.5), y: sy, z: cz - d / 2 + sd * (j + 0.5),
          hx: sw / 2, hy: T / 2, hz: sd / 2, mesh: this.box(sw, T, sd, this.m.slab, 4, 4),
          kind: 'slab', building: b, floor: f, density: 2.4,
        });
      }
    }
    return b;
  }

  wallRow(b, f, x, y, z, len, h, axis, door, mat) {
    const n = Math.max(1, Math.round(len / 4));
    const seg = len / n;
    const put = (off, yy, sl, sh) => {
      const px = axis === 'x' ? x + off : x, pz = axis === 'x' ? z : z + off;
      const sx = axis === 'x' ? sl : T, sz = axis === 'x' ? T : sl;
      this.addBlock({ x: px, y: yy, z: pz, hx: sx / 2, hy: sh / 2, hz: sz / 2, mesh: this.box(sx, sh, sz, mat), kind: 'wall', building: b, floor: f, density: 2.4 });
    };
    const doorIdx = Math.floor(n / 2);
    for (let i = 0; i < n; i++) {
      const off = -len / 2 + seg * (i + 0.5);
      if (door && i === doorIdx) {
        const dw = Math.min(1.8, seg - 0.6), side = (seg - dw) / 2, dh = 2.3, bottom = y - h / 2;
        put(off - seg / 2 + side / 2, y, side, h);
        put(off + seg / 2 - side / 2, y, side, h);
        put(off, bottom + dh + (h - dh) / 2, dw, h - dh);
      } else {
        put(off, y, seg, h);
      }
    }
  }

  rooftop(b) {
    const top = b.floors * FLOOR_H;
    if (Math.random() < 0.8) {
      const x = b.cx + rnd(-b.w / 4, b.w / 4), z = b.cz + rnd(-b.d / 4, b.d / 4);
      this.addBlock({ x, y: top + 0.5, z, hx: 0.8, hy: 0.5, hz: 0.6, mesh: this.box(1.6, 1, 1.2, this.m.ac, 2, 2), kind: 'prop', building: b, floor: b.floors, density: 1 });
    }
    if (Math.random() < 0.5) {
      const x = b.cx + rnd(-b.w / 3, b.w / 3), z = b.cz + rnd(-b.d / 3, b.d / 3);
      this.addBlock({ x, y: top + 0.8, z, hx: 0.9, hy: 0.8, hz: 0.9, mesh: new THREE.Mesh(this.geo.tank, this.m.metal), kind: 'prop', building: b, floor: b.floors, density: 0.6 });
    }
  }

  roof(b) {
    const y = b.floors * FLOOR_H;
    const alongX = b.w >= b.d;
    const span = (alongX ? b.d : b.w) / 2 + 0.35;
    const len = (alongX ? b.w : b.d) + 0.7;
    const rh = rnd(1.6, 2.4);
    const shape = new THREE.Shape();
    shape.moveTo(-span, 0); shape.lineTo(span, 0); shape.lineTo(0, rh); shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false });
    geo.translate(0, 0, -len / 2);
    if (alongX) geo.rotateY(Math.PI / 2);
    const pts = new Float32Array(geo.attributes.position.array);
    const col = this.R.ColliderDesc.convexHull(pts);
    const mesh = new THREE.Mesh(geo, pick(this.m.roofs));
    this.addBlock({ x: b.cx, y, z: b.cz, hx: b.w / 2, hy: rh / 2, hz: b.d / 2, mesh, collider: col, kind: 'roof', building: b, floor: b.floors, density: 0.8 });
  }

  buildingLadder(b, side) {
    const N = [[0, 1], [0, -1], [1, 0], [-1, 0]][side];
    let x, z;
    if (N[0] === 0) { x = b.cx + rnd(-b.w / 2 + 1.4, b.w / 2 - 1.4); z = b.cz + N[1] * (b.d / 2 + 0.12); }
    else { z = b.cz + rnd(-b.d / 2 + 1.4, b.d / 2 - 1.4); x = b.cx + N[0] * (b.w / 2 + 0.12); }
    this.ladder(b, x, z, 0, b.floors * FLOOR_H, N[0], N[1]);
  }

  ladderGeo(h) {
    const key = h.toFixed(2);
    let g = this.ladderGeos.get(key);
    if (g) return g;
    const parts = [
      new THREE.BoxGeometry(0.07, h, 0.07).translate(-0.32, 0, 0),
      new THREE.BoxGeometry(0.07, h, 0.07).translate(0.32, 0, 0),
    ];
    for (let y = -h / 2 + 0.25; y < h / 2 - 0.1; y += 0.32) parts.push(new THREE.BoxGeometry(0.64, 0.05, 0.05).translate(0, y, 0));
    g = mergeGeometries(parts);
    this.ladderGeos.set(key, g);
    return g;
  }

  ladder(b, x, z, y0, y1, nx, nz) {
    const h = y1 - y0 + 1.0;
    const mesh = new THREE.Mesh(this.ladderGeo(h), this.m.ladder);
    const blk = this.addBlock({ x, y: y0 + h / 2, z, hx: 0.35, hy: h / 2, hz: 0.05, rotY: nx !== 0 ? Math.PI / 2 : 0, mesh, kind: 'ladder', building: b, floor: 0.5, density: 1 });
    blk.lad = { x, z, y0, y1, nx, nz, blk };
    this.ladders.push(blk);
  }

  ladderAt(p) {
    for (const b of this.ladders) {
      if (b.freed || b.dead) continue;
      const l = b.lad;
      const dx = p.x - l.x, dz = p.z - l.z;
      const out = dx * l.nx + dz * l.nz;
      const along = Math.abs(dx * l.nz - dz * l.nx);
      if (out > -0.15 && out < 1.0 && along < 0.75 && p.y > l.y0 - 0.2 && p.y < l.y1 + 1.25) return l;
    }
    return null;
  }

  hill(cx, cz) {
    let y = 0;
    for (let k = 0; k < 7; k++) {
      const s = 20 - 2 * k, h = 0.45;
      this.addBlock({ x: cx, y: y + h / 2, z: cz, hx: s / 2, hy: h / 2, hz: s / 2, mesh: this.box(s, h, s, k === 6 ? this.m.grass : this.m.rock, 4, 4), kind: 'terrain' });
      y += h;
    }
    const top = y;
    const b = { cx, cz, w: 8, d: 8, floors: 2, blocks: [], down: false, height: 16, tower: true };
    this.buildings.push(b);
    const legH = 12;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      this.addBlock({ x: cx + sx * 3.2, y: top + legH / 2, z: cz + sz * 3.2, hx: 0.22, hy: legH / 2, hz: 0.22, mesh: this.box(0.44, legH, 0.44, this.m.wood, 1, 2), kind: 'wall', building: b, floor: 0, density: 1.5 });
    }
    const py = top + legH + 0.2;
    this.addBlock({ x: cx, y: py, z: cz, hx: 4, hy: 0.2, hz: 4, mesh: this.box(8, 0.4, 8, this.m.wood, 2, 2), kind: 'slab', building: b, floor: 1, density: 1 });
    const ry = py + 0.7;
    const rail = (x, z, w, d) => this.addBlock({ x, y: ry, z, hx: w / 2, hy: 0.5, hz: d / 2, mesh: this.box(w, 1, d, this.m.wood, 2, 2), kind: 'prop', building: b, floor: 2, density: 1 });
    rail(cx, cz - 3.94, 8, 0.12);
    rail(cx + 3.94, cz, 0.12, 7.6);
    rail(cx - 3.94, cz, 0.12, 7.6);
    rail(cx - 2.45, cz + 3.94, 3.1, 0.12);
    rail(cx + 2.45, cz + 3.94, 3.1, 0.12);
    this.ladder(b, cx, cz + 4.12, top, py + 0.2, 0, 1);
  }

  // Props: geometria fusionada con color por vertice => todos comparten 1 material/1 batch
  treeGeo() {
    const cache = this.propCache.trees;
    if (cache.length >= 12) return pick(cache);
    const pine = cache.length % 5 < 2;
    const h = rnd(2.8, 4);
    const leaf = pick([0x3f7a2e, 0x5a8f34, 0x2f6b3a, 0x4c7f2a]);
    const parts = [this.part(this.geo.trunk, 0x5a3f2a, 0, 0, 0, 1, h, 1)];
    if (pine) {
      for (let k = 0; k < 3; k++) {
        const s = 2.3 - k * 0.55;
        parts.push(this.part(this.geo.cone, leaf, 0, h / 2 + 0.4 + k * 1.05, 0, s, 2.2, s));
      }
    } else {
      for (let k = 0; k < 3; k++) {
        const s = rnd(1.4, 2.1);
        parts.push(this.part(this.geo.ico, leaf, rnd(-0.6, 0.6), h / 2 + 0.7 + rnd(0, 1.1), rnd(-0.6, 0.6), s, s, s));
      }
    }
    const t = { geo: mergeGeometries(parts), h };
    cache.push(t);
    return t;
  }

  tree(x, z) {
    const t = this.treeGeo();
    this.addBlock({ x, y: t.h / 2, z, hx: 0.25, hy: t.h / 2, hz: 0.25, mesh: new THREE.Mesh(t.geo, this.propMat), kind: 'tree', density: 0.6, rotY: Math.random() * 6.28 });
  }

  car(x, z, rotY) {
    const color = pick([0xc0392b, 0x2e86de, 0xf1c40f, 0xecf0f1, 0x27ae60, 0x2c3e50, 0xe67e22, 0x8e44ad]);
    let geo = this.propCache.cars.get(color);
    if (!geo) {
      const parts = [
        this.part(this.geo.carBody, color, 0, -0.1, 0),
        this.part(this.geo.carCabin, 0x1c2a36, -0.2, 0.55, 0),
        this.part(this.geo.carRoof, color, -0.2, 0.88, 0),
        this.part(this.geo.head, 0xfff6d0, 1.99, 0.02, 0.6, 0.1, 1, 1),
        this.part(this.geo.head, 0xfff6d0, 1.99, 0.02, -0.6, 0.1, 1, 1),
        this.part(this.geo.head, 0xd0201a, -1.99, 0.02, 0.6, 0.1, 1, 1),
        this.part(this.geo.head, 0xd0201a, -1.99, 0.02, -0.6, 0.1, 1, 1),
      ];
      for (const [wx, wz] of [[1.25, 0.85], [-1.25, 0.85], [1.25, -0.85], [-1.25, -0.85]]) parts.push(this.part(this.geo.wheel, 0x151515, wx, -0.5, wz));
      geo = mergeGeometries(parts);
      this.propCache.cars.set(color, geo);
    }
    const b = this.addBlock({ x, y: 0.86, z, hx: 2, hy: 0.86, hz: 0.95, mesh: new THREE.Mesh(geo, this.propMat), kind: 'car', density: 0.35, rotY });
    b.color = color;
  }

  // carroceria sin ruedas (para autos manejables con ruedas animadas)
  carBodyGeo(color) {
    const key = 'body' + color;
    let geo = this.propCache.cars.get(key);
    if (!geo) {
      geo = mergeGeometries([
        this.part(this.geo.carBody, color, 0, -0.1, 0),
        this.part(this.geo.carCabin, 0x1c2a36, -0.2, 0.55, 0),
        this.part(this.geo.carRoof, color, -0.2, 0.88, 0),
        this.part(new THREE.BoxGeometry(0.3, 0.08, 1.6), 0x222222, -1.95, 0.32, 0),
      ]);
      this.propCache.cars.set(key, geo);
    }
    return geo;
  }

  wheelGeo() {
    if (!this.propCache.wheel) {
      const tire = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 16).rotateX(Math.PI / 2);
      const hub = new THREE.CylinderGeometry(0.2, 0.2, 0.3, 10).rotateX(Math.PI / 2);
      this.propCache.wheel = mergeGeometries([
        this.part(tire, 0x151515),
        this.part(hub, 0xb8bec4),
        this.part(new THREE.BoxGeometry(0.07, 0.3, 0.31), 0x6b7177),
        this.part(new THREE.BoxGeometry(0.3, 0.07, 0.31), 0x6b7177),
      ]);
    }
    return this.propCache.wheel;
  }

  lamp(x, z, rotY) {
    if (!this.propCache.lamp) {
      this.propCache.lamp = mergeGeometries([
        this.part(this.geo.pole, 0x5d6368),
        this.part(this.geo.arm, 0x5d6368, 0.55, 2.6, 0),
        this.part(this.geo.head, 0xfff3c4, 1.1, 2.52, 0),
      ]);
    }
    this.addBlock({ x, y: 2.7, z, hx: 0.12, hy: 2.7, hz: 0.12, mesh: new THREE.Mesh(this.propCache.lamp, this.propMat), kind: 'prop', density: 1.2, rotY });
  }

  bench(x, z, rotY) {
    if (!this.propCache.bench) {
      this.propCache.bench = mergeGeometries([
        this.part(new THREE.BoxGeometry(1.8, 0.1, 0.5), 0x7a5532, 0, 0.2, 0),
        this.part(new THREE.BoxGeometry(1.8, 0.5, 0.08), 0x7a5532, 0, 0.5, -0.22),
        this.part(new THREE.BoxGeometry(0.08, 0.45, 0.45), 0x4d5358, -0.75, -0.05, 0),
        this.part(new THREE.BoxGeometry(0.08, 0.45, 0.45), 0x4d5358, 0.75, -0.05, 0),
      ]);
    }
    this.addBlock({ x, y: 0.28, z, hx: 0.9, hy: 0.28, hz: 0.3, mesh: new THREE.Mesh(this.propCache.bench, this.propMat), kind: 'prop', density: 0.8, rotY });
  }

  streetProps() {
    const lines = [-30, 0, 30];
    const nearCross = (a) => ROAD_LINES.some((l) => Math.abs(a - l) < 7);
    for (const c of lines) {
      for (let a = -52; a <= 52; a += 13) {
        if (nearCross(a)) continue;
        let side = Math.random() < 0.5 ? -1 : 1;
        let r = Math.random();
        if (r < 0.32) this.tree(c + side * 5.2, a + rnd(-2, 2));
        else if (r < 0.55) this.lamp(c + side * 4.6, a, side > 0 ? Math.PI : 0);
        side = Math.random() < 0.5 ? -1 : 1;
        r = Math.random();
        if (r < 0.32) this.tree(a + rnd(-2, 2), c + side * 5.2);
        else if (r < 0.55) this.lamp(a, c + side * 4.6, side > 0 ? Math.PI / 2 : -Math.PI / 2);
      }
    }
    for (const c of ROAD_LINES) {
      for (let k = 0; k < 2; k++) {
        let a = rnd(-54, 54);
        if (nearCross(a)) a += 15;
        if (Math.abs(a) > 56) continue;
        const lane = Math.random() < 0.5 ? -2.4 : 2.4;
        if (Math.random() < 0.5) this.car(c + lane, a, Math.PI / 2 + (lane > 0 ? 0 : Math.PI));
        else this.car(a, c + lane, lane > 0 ? 0 : Math.PI);
      }
    }
  }

  // rayo hacia arriba: true si no hay nada encima
  exposedUp(x, y, z, excludeCollider) {
    this.ray.origin = { x, y, z };
    this.ray.dir = { x: 0, y: 1, z: 0 };
    const hit = this.world.castRay(this.ray, 120, true, undefined, undefined, excludeCollider);
    return !hit;
  }
}
