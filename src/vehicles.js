import * as THREE from 'three';
import { settings } from './settings.js';

// Ruedas en coordenadas del auto (+x = adelante, +z = derecha). 0 y 1 son las delanteras.
const WHEELS = [[1.25, 0.85], [1.25, -0.85], [-1.25, 0.85], [-1.25, -0.85]];
const CONN_Y = -0.3;
const REST = 0.35;
const RADIUS = 0.36;
const MASS = 7;
const UP = new THREE.Vector3(0, 1, 0);

const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _pos = new THREE.Vector3();
const _tgt = new THREE.Vector3();
const _dir = new THREE.Vector3();
const rnd = (a, b) => a + Math.random() * (b - a);

export class Vehicles {
  constructor(game) {
    this.g = game;
    this.list = [];
    this.driving = null;
    this.near = null;
    this.yawOff = 0;
    this.pitch = 0.3;
    this.camYaw = 0;
    this.lastMouse = -99;
    this.flipCd = 0;
    this.fov = settings.fov;
    this.capsule = new game.R.Capsule(0.5, 0.35);
    this.ray = new game.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
    this.notLadder = (c) => {
      const b = game.city.byHandle.get(c.handle);
      return !b || b.kind !== 'ladder';
    };
    this.lampGeo = new THREE.BoxGeometry(0.06, 0.16, 0.36);
    this.headMat = new THREE.MeshStandardMaterial({ color: 0xfff6d0, emissive: 0xfff1c0, emissiveIntensity: 1.6 });
  }

  // ---------- ciclo de vida ----------
  clear() {
    if (this.driving) this.leave();
    for (const v of this.list) this.g.physics.removeVehicleController(v.ctrl);
    this.list = [];
    this.near = null;
  }

  onRemoved(b) {
    const v = b.vehicle;
    if (!v) return;
    if (this.driving === v) {
      const t = b.body.translation();
      this.leave();
      this.g.player.teleport({ x: THREE.MathUtils.clamp(t.x, -62, 62), y: Math.max(1.6, Math.min(t.y, 60)), z: THREE.MathUtils.clamp(t.z, -62, 62) });
    }
    this.g.physics.removeVehicleController(v.ctrl);
    this.list = this.list.filter((x) => x !== v);
    b.vehicle = null;
  }

  nearest() {
    const p = this.g.player.pos;
    let best = null, bd = 3.6;
    for (const b of this.g.city.blocks) {
      if (b.kind !== 'car' || b.dead || b.dissolving) continue;
      const t = b.freed ? b.body.translation() : b.p;
      if (Math.abs(t.y - p.y) > 2.6) continue;
      const d = Math.hypot(t.x - p.x, t.z - p.z);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  // convierte un auto estacionado en un vehiculo con suspension y ruedas
  makeVehicle(b) {
    const g = this.g, city = g.city, R = g.R, world = g.physics;
    if (!b.freed) city.free(b, false);
    city.detach(b);
    city.root.remove(b.mesh);
    const vis = this.buildVisual(b.color ?? 0xc0392b);
    b.mesh = vis.group;
    const t0 = b.body.translation(), r0 = b.body.rotation();
    vis.group.position.set(t0.x, t0.y, t0.z);
    vis.group.quaternion.set(r0.x, r0.y, r0.z, r0.w);
    city.root.add(vis.group);

    // chasis: caja mas alta que el suelo (las ruedas son rayos) y centro de masa bajo
    city.byHandle.delete(b.collider.handle);
    world.removeCollider(b.collider, false);
    const cd = R.ColliderDesc.cuboid(2.0, 0.5, 0.95)
      .setTranslation(0, 0.25, 0)
      .setFriction(0.35)
      .setRestitution(0.1)
      .setMassProperties(MASS, { x: 0, y: -0.35, z: 0 }, { x: 5, y: 17, z: 16 }, { x: 0, y: 0, z: 0, w: 1 });
    b.collider = world.createCollider(cd, b.body);
    city.byHandle.set(b.collider.handle, b);
    b.hx = 2; b.hy = 0.75; b.hz = 0.95;
    b.rad = Math.hypot(b.hx, b.hy, b.hz);
    b.body.setLinearDamping(0.05);
    b.body.setAngularDamping(0.6);
    b.body.enableCcd(true);
    b.body.setTranslation({ x: t0.x, y: t0.y + 0.15, z: t0.z }, true);

    const ctrl = world.createVehicleController(b.body);
    for (const [x, z] of WHEELS) ctrl.addWheel({ x, y: CONN_Y, z }, { x: 0, y: -1, z: 0 }, { x: 0, y: 0, z: 1 }, REST, RADIUS);
    for (let i = 0; i < 4; i++) {
      ctrl.setWheelSuspensionStiffness(i, 30);
      ctrl.setWheelSuspensionCompression(i, 2.3);
      ctrl.setWheelSuspensionRelaxation(i, 3.1);
      ctrl.setWheelMaxSuspensionTravel(i, 0.3);
      ctrl.setWheelFrictionSlip(i, 1.8);
    }
    const v = {
      block: b, body: b.body, ctrl, vis,
      steer: 0, speed: 0, throttle: 0, braking: false, hand: false, turbo: false,
      prevVel: new THREE.Vector3(), crashCd: 1,
    };
    b.vehicle = v;
    this.list.push(v);
    return v;
  }

  buildVisual(color) {
    const city = this.g.city;
    const group = new THREE.Group();
    const body = new THREE.Mesh(city.carBodyGeo(color), city.propMat);
    body.castShadow = body.receiveShadow = true;
    group.add(body);
    const brakeMat = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff2010, emissiveIntensity: 0.7 });
    for (const z of [0.6, -0.6]) {
      const bl = new THREE.Mesh(this.lampGeo, brakeMat); bl.position.set(-2.02, 0.02, z);
      const hl = new THREE.Mesh(this.lampGeo, this.headMat); hl.position.set(2.02, 0.02, z);
      group.add(bl, hl);
    }
    const wheels = [];
    for (const [x, z] of WHEELS) {
      const pivot = new THREE.Group();
      pivot.position.set(x, CONN_Y - REST, z);
      const spin = new THREE.Mesh(city.wheelGeo(), city.propMat);
      spin.castShadow = true;
      pivot.add(spin);
      group.add(pivot);
      wheels.push({ pivot, spin });
    }
    return { group, wheels, brakeMat };
  }

  // ---------- entrar / salir ----------
  enter(b) {
    const g = this.g, p = g.player;
    const v = b.vehicle || this.makeVehicle(b);
    this.driving = v;
    p.driving = v;
    p.ladder = null;
    p.collider.setEnabled(false);
    this.camYaw = this.carYaw(v, 0);
    this.yawOff = 0;
    this.pitch = 0.3;
    this.fov = g.camera.fov;
    v.prevVel.set(0, 0, 0);
    v.crashCd = 1;
    g.audio.door();
  }

  leave() {
    const g = this.g, p = g.player;
    this.driving = null;
    p.driving = null;
    p.collider.setEnabled(true);
    g.audio.setEngine(0, 0, 0);
    g.camera.fov = settings.fov;
    g.camera.updateProjectionMatrix();
    this.fov = settings.fov;
  }

  freeAt(pos) {
    let blocked = false;
    this.g.physics.intersectionsWithShape(pos, { x: 0, y: 0, z: 0, w: 1 }, this.capsule, () => { blocked = true; return false; });
    return !blocked;
  }

  exit() {
    const g = this.g, v = this.driving;
    if (!v) return;
    const b = v.block;
    const t = b.body.translation(), r = b.body.rotation();
    _q.set(r.x, r.y, r.z, r.w);
    _right.set(0, 0, 1).applyQuaternion(_q).setY(0);
    if (_right.lengthSq() < 0.01) _right.set(1, 0, 0);
    _right.normalize();
    _fwd.set(1, 0, 0).applyQuaternion(_q).setY(0);
    if (_fwd.lengthSq() < 0.01) _fwd.set(0, 0, 1);
    _fwd.normalize();
    const y = Math.max(t.y, 0.9) + 0.3;
    const cands = [
      [-_right.x * 2.3, -_right.z * 2.3], [_right.x * 2.3, _right.z * 2.3],
      [-_fwd.x * 3.4, -_fwd.z * 3.4], [_fwd.x * 3.4, _fwd.z * 3.4],
    ];
    let spot = null;
    for (const [dx, dz] of cands) {
      const pos = { x: t.x + dx, y, z: t.z + dz };
      if (Math.abs(pos.x) < 65 && Math.abs(pos.z) < 65 && this.freeAt(pos)) { spot = pos; break; }
    }
    if (!spot) spot = { x: t.x, y: t.y + 2.4, z: t.z };
    const yaw = this.camYaw + this.yawOff;
    this.leave();
    g.player.teleport({ ...spot, yaw });
    g.player.pitch = 0;
    g.audio.door();
  }

  // ---------- conduccion ----------
  carYaw(v, fallback) {
    const r = v.body.rotation();
    _q.set(r.x, r.y, r.z, r.w);
    _fwd.set(1, 0, 0).applyQuaternion(_q);
    if (Math.abs(_fwd.x) + Math.abs(_fwd.z) < 0.2) return fallback;
    return Math.atan2(-_fwd.x, -_fwd.z);
  }

  flip() {
    const v = this.driving;
    if (!v || this.flipCd > 0) return;
    const b = v.block, t = b.body.translation();
    const yaw = this.carYaw(v, this.camYaw);
    _q.setFromAxisAngle(UP, yaw + Math.PI / 2);
    b.body.setTranslation({ x: t.x, y: t.y + 1.6, z: t.z }, true);
    b.body.setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }, true);
    b.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    b.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.flipCd = 1.5;
    this.g.audio.door();
  }

  look(dx, dy) {
    const s = 0.0022 * settings.sensitivity;
    this.yawOff -= dx * s;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * s * (settings.invertY ? -1 : 1), -0.15, 1.2);
    this.lastMouse = this.g.time;
  }

  // antes del paso de fisica: fuerzas de motor, direccion y frenos
  update(dt) {
    const g = this.g, inp = g.input;
    const active = this.driving && g.state === 'playing' && g.player.alive;
    if (!this.driving) g.audio.setEngine(0, 0, 0);
    this.flipCd -= dt;
    // en Rapier el freno es un impulso maximo por paso: se escala con dt para que
    // frene igual a 60 o a 144 FPS (decel en m/s2 repartida en 4 ruedas)
    const brakeImp = (decel) => (decel * MASS * dt) / 4;
    for (const v of this.list) {
      if (v.block.dead) continue;
      const ctrl = v.ctrl, body = v.body;
      const lv = body.linvel(), r = body.rotation();
      _q.set(r.x, r.y, r.z, r.w);
      _fwd.set(1, 0, 0).applyQuaternion(_q);
      const speed = lv.x * _fwd.x + lv.y * _fwd.y + lv.z * _fwd.z;
      v.speed = speed;
      let engine = 0, brake = 0, steerTarget = 0, hand = false, turbo = false;
      if (v === this.driving && active) {
        const fwdKey = inp.key('KeyW') || inp.key('ArrowUp');
        const backKey = inp.key('KeyS') || inp.key('ArrowDown');
        steerTarget = ((inp.key('KeyA') || inp.key('ArrowLeft')) ? 1 : 0) - ((inp.key('KeyD') || inp.key('ArrowRight')) ? 1 : 0);
        hand = inp.key('Space');
        turbo = (inp.key('ShiftLeft') || inp.key('ShiftRight')) && fwdKey && g.player.stamina > 1;
        if (fwdKey) { if (speed < -1) brake = brakeImp(14); else engine = 1; }
        if (backKey) { if (speed > 1) brake = brakeImp(14); else engine = -0.6; }
        if (!fwdKey && !backKey) brake = brakeImp(1.5);
        if (turbo) g.player.stamina = Math.max(0, g.player.stamina - 22 * dt);
      } else {
        brake = brakeImp(9);
      }
      const absS = Math.abs(speed);
      const vmax = engine < 0 ? 9 : turbo ? 44 : 31;
      const force = engine * (turbo ? 26 : 17) * Math.max(0, 1 - absS / vmax);
      v.steer += (steerTarget - v.steer) * Math.min(1, dt * 5);
      const maxSteer = 0.55 / (1 + absS * 0.055);
      for (let i = 0; i < 4; i++) {
        const front = i < 2;
        ctrl.setWheelEngineForce(i, force);
        ctrl.setWheelSteering(i, front ? v.steer * maxSteer : 0);
        ctrl.setWheelBrake(i, !front && hand ? brakeImp(20) : brake);
        ctrl.setWheelFrictionSlip(i, !front && hand ? 0.55 : front ? 1.9 : 1.75);
      }
      ctrl.updateVehicle(dt, g.R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, this.notLadder);
      v.throttle = engine;
      v.braking = brake > brakeImp(5);
      v.hand = hand;
      v.turbo = turbo;
    }
  }

  // despues del paso de fisica: ruedas, luces, particulas, choques
  postStep(dt) {
    const g = this.g;
    for (const v of this.list) {
      if (v.block.dead) continue;
      const ctrl = v.ctrl;
      for (let i = 0; i < 4; i++) {
        const w = v.vis.wheels[i];
        w.pivot.position.y = CONN_Y - (ctrl.wheelSuspensionLength(i) ?? REST);
        w.pivot.rotation.y = ctrl.wheelSteering(i) ?? 0;
        w.spin.rotation.z = -(ctrl.wheelRotation(i) ?? 0);
      }
      v.vis.brakeMat.emissiveIntensity = v.braking || v.hand ? 3.2 : 0.7;
    }
    const v = this.driving;
    if (!v || v.block.dead) return;
    const b = v.block;
    const t = b.body.translation(), r = b.body.rotation(), lv = b.body.linvel();
    _q.set(r.x, r.y, r.z, r.w);
    _fwd.set(1, 0, 0).applyQuaternion(_q);

    // daño por choque fuerte (cambio brusco de velocidad)
    _v.set(lv.x, lv.y, lv.z);
    const dv = _v.distanceTo(v.prevVel);
    v.prevVel.copy(_v);
    v.crashCd -= dt;
    if (dv > 15 && v.crashCd <= 0 && g.playerActive()) {
      g.player.damage((dv - 15) * 3.2, 'crash');
      g.audio.crash(Math.min(1, dv / 30));
      g.addShake(Math.min(0.6, dv * 0.02));
      v.crashCd = 0.3;
    }

    const speed = _v.length();
    if (speed > 9) this.smash(v, t, lv, speed);

    // humo del escape, turbo y polvo
    if (v.throttle !== 0 && Math.random() < 0.5) {
      _w.set(-2.05, -0.15, 0.55).applyQuaternion(_q).add(t);
      g.effects.smoke.emit(_w.x, _w.y, _w.z, -_fwd.x * 1.5 + rnd(-0.3, 0.3), 0.6, -_fwd.z * 1.5 + rnd(-0.3, 0.3), 0.9, 0.5, 0x5a5a5a, 0.3);
      if (v.turbo) {
        for (let k = 0; k < 2; k++) g.effects.fire.emit(_w.x, _w.y, _w.z, -_fwd.x * 7 + rnd(-1, 1), rnd(0, 1), -_fwd.z * 7 + rnd(-1, 1), 0.2, 1.1, 0x4fc3ff, 1);
      }
    }
    if ((Math.abs(v.speed) > 10 || (v.hand && Math.abs(v.speed) > 5)) && Math.random() < 0.6) {
      for (const i of [2, 3]) {
        if (!v.ctrl.wheelIsInContact(i)) continue;
        const cp = v.ctrl.wheelContactPoint(i);
        if (!cp) continue;
        g.effects.dust.emit(cp.x, cp.y + 0.1, cp.z, rnd(-1, 1), rnd(0.3, 1.2), rnd(-1, 1), v.hand ? 1.6 : 1.1, v.hand ? 1.6 : 1, v.hand ? 0xd8d8d8 : 0x9a8f80, v.hand ? 0.45 : 0.3);
      }
    }
    g.audio.setEngine(1, Math.min(1, Math.abs(v.speed) / 32), Math.abs(v.throttle));
  }

  // a alta velocidad el auto atraviesa arboles, postes, autos, piezas construidas y (muy rapido) paredes
  smash(v, t, lv, speed) {
    const g = this.g, city = g.city, b0 = v.block;
    const sgn = v.speed >= 0 ? 1 : -1;
    const fx = t.x + _fwd.x * 2.3 * sgn, fy = t.y + 0.2, fz = t.z + _fwd.z * 2.3 * sgn;
    let hits = 0;
    for (const o of city.blocks) {
      if (o === b0 || o.freed || o.dead || o.kind === 'terrain' || o.kind === 'ladder' || o.kind === 'roof') continue;
      const heavy = o.kind === 'wall' || o.kind === 'slab';
      if (heavy && speed < 15) continue;
      const dx = o.p.x - fx, dy = o.p.y - fy, dz = o.p.z - fz;
      let hit;
      if (heavy) hit = Math.abs(dx) < o.hx + 0.9 && Math.abs(dy) < o.hy + 0.6 && Math.abs(dz) < o.hz + 0.9;
      else if (o.kind === 'built') hit = dx * dx + dz * dz < 2.4 * 2.4 && Math.abs(dy) < o.hy + 1;
      else hit = dx * dx + dz * dz < (o.kind === 'car' ? 2.6 : 1.1) ** 2 && Math.abs(dy) < o.hy + 0.8;
      if (!hit) continue;
      city.free(o, false);
      const m = o.body.mass();
      o.body.applyImpulse({ x: lv.x * m * 0.7, y: m * 3, z: lv.z * m * 0.7 }, true);
      if (++hits > 3) break;
    }
    if (hits) {
      v.body.setLinvel({ x: lv.x * 0.88, y: lv.y, z: lv.z * 0.88 }, true);
      g.audio.crash(0.5);
      g.effects.dustBurst({ x: fx, y: 0, z: fz }, 2, 14);
      g.addShake(0.15);
    }
  }

  // ---------- camara en tercera persona ----------
  applyCamera(cam, dt, shake) {
    const v = this.driving, b = v.block;
    const t = b.body.translation();
    _tgt.set(t.x, t.y + 1.3, t.z);
    const yaw = this.carYaw(v, this.camYaw);
    const d = Math.atan2(Math.sin(yaw - this.camYaw), Math.cos(yaw - this.camYaw));
    this.camYaw += d * Math.min(1, dt * 4);
    if (this.g.time - this.lastMouse > 1.2 && Math.abs(v.speed) > 3) this.yawOff *= Math.exp(-dt * 2.5);
    const cy = this.camYaw + this.yawOff, p = this.pitch;
    const dist = 7 + Math.min(4, Math.abs(v.speed) * 0.08);
    _dir.set(-Math.sin(cy) * Math.cos(p), -Math.sin(p), -Math.cos(cy) * Math.cos(p));
    _pos.copy(_tgt).addScaledVector(_dir, -dist);
    this.ray.origin = { x: _tgt.x, y: _tgt.y, z: _tgt.z };
    this.ray.dir = { x: -_dir.x, y: -_dir.y, z: -_dir.z };
    const hit = this.g.physics.castRay(this.ray, dist, true, undefined, undefined, undefined, b.body, this.notLadder);
    if (hit) _pos.copy(_tgt).addScaledVector(_dir, -Math.max(1.2, hit.timeOfImpact - 0.3));
    if (_pos.y < 0.4) _pos.y = 0.4;
    cam.position.copy(_pos).add(shake);
    cam.lookAt(_tgt);
    const fov = settings.fov + Math.min(14, Math.abs(v.speed) * 0.35) + (v.turbo ? 6 : 0);
    this.fov += (fov - this.fov) * Math.min(1, dt * 3);
    if (Math.abs(cam.fov - this.fov) > 0.05) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }
}
