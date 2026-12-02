import * as THREE from 'three';
import { settings } from './settings.js';

const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _flow = new THREE.Vector3();

export class Player {
  constructor(game) {
    this.g = game;
    const R = game.R;
    this.body = game.physics.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -200, 0));
    this.collider = game.physics.createCollider(R.ColliderDesc.capsule(0.5, 0.35).setFriction(0), this.body);
    this.ctrl = game.physics.createCharacterController(0.03);
    this.ctrl.enableAutostep(0.5, 0.2, false);
    this.ctrl.enableSnapToGround(0.35);
    this.ctrl.setMaxSlopeClimbAngle(THREE.MathUtils.degToRad(50));
    this.ctrl.setMinSlopeSlideAngle(THREE.MathUtils.degToRad(60));
    this.ctrl.setApplyImpulsesToDynamicBodies(true);
    this.ctrl.setCharacterMass(70);
    this.pos = new THREE.Vector3(0, -200, 0);
    this.vel = new THREE.Vector3();
    this.ext = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0;
    this.health = 100; this.oxygen = 100; this.stamina = 100;
    this.alive = false;
    this.grounded = false;
    this.lastHurt = -99;
    this.hurtSound = 0;
    this.jumpCd = 0;
    this.bob = 0;
    this.ladder = null;
    this.inWater = false;
    this.headUnder = false;
    this.driving = null;
    this.ray = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
    const city = game.city;
    this.pred = (col) => {
      const b = city.byHandle.get(col.handle);
      return !b || b.kind !== 'ladder';
    };
  }

  spawn(p) {
    this.driving = null;
    this.collider.setEnabled(true);
    this.pos.set(p.x, p.y ?? 1.6, p.z);
    this.body.setTranslation(this.pos, true);
    this.body.setNextKinematicTranslation(this.pos);
    this.vel.set(0, 0, 0); this.ext.set(0, 0, 0);
    this.health = 100; this.oxygen = 100; this.stamina = 100;
    this.alive = true;
    this.grounded = false;
    this.yaw = p.yaw ?? Math.random() * Math.PI * 2;
    this.pitch = 0;
    this.lastHurt = -99;
  }

  teleport(p) {
    this.pos.set(p.x, p.y ?? 1.6, p.z);
    this.body.setTranslation(this.pos, true);
    this.body.setNextKinematicTranslation(this.pos);
    this.vel.set(0, 0, 0); this.ext.set(0, 0, 0);
    if (p.yaw !== undefined) this.yaw = p.yaw;
  }

  park() {
    this.alive = false;
    this.pos.set(0, -200, 0);
    this.body.setTranslation(this.pos, true);
    this.body.setNextKinematicTranslation(this.pos);
  }

  look(dx, dy) {
    const s = 0.0022 * settings.sensitivity;
    this.yaw -= dx * s;
    this.pitch -= dy * s * (settings.invertY ? -1 : 1);
    this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch));
  }

  heal(n) { this.health = Math.min(100, this.health + n); }

  damage(amount, cause) {
    if (!this.alive || amount <= 0) return;
    this.health -= amount;
    this.lastHurt = this.g.time;
    this.g.ui.hurt(amount);
    if (amount > 4 || this.g.time > this.hurtSound) {
      this.g.audio.hurt();
      this.hurtSound = this.g.time + 0.45;
    }
    if (this.health <= 0) {
      this.health = 0;
      this.alive = false;
      this.g.onPlayerDeath(cause);
    }
  }

  push(x, z, k) {
    k = Math.min(1, k);
    this.ext.x += (x - this.ext.x) * k;
    this.ext.z += (z - this.ext.z) * k;
  }

  sheltered() {
    if (this.driving) return true; // el techo del auto protege
    this.ray.origin = { x: this.pos.x, y: this.pos.y + 0.9, z: this.pos.z };
    this.ray.dir = { x: 0, y: 1, z: 0 };
    return !!this.g.physics.castRay(this.ray, 120, true, undefined, undefined, this.collider, undefined, this.pred);
  }

  update(dt) {
    if (!this.alive || this.driving) return;
    const g = this.g, inp = g.input, R = g.R;
    let fx = 0, fz = 0;
    if (inp.key('KeyW') || inp.key('ArrowUp')) fz -= 1;
    if (inp.key('KeyS') || inp.key('ArrowDown')) fz += 1;
    if (inp.key('KeyA') || inp.key('ArrowLeft')) fx -= 1;
    if (inp.key('KeyD') || inp.key('ArrowRight')) fx += 1;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    let dx = fx * cos + fz * sin, dz = -fx * sin + fz * cos;
    const len = Math.hypot(dx, dz);
    if (len > 0) { dx /= len; dz /= len; }

    const wl = g.water.levelAt(this.pos.x, this.pos.z);
    this.inWater = wl > this.pos.y - 0.25;
    this.headUnder = wl > this.pos.y + 0.7;

    const moving = len > 0;
    const sprint = (inp.key('ShiftLeft') || inp.key('ShiftRight')) && moving && this.stamina > 1 && !this.inWater;
    if (sprint) this.stamina = Math.max(0, this.stamina - 20 * dt);
    else this.stamina = Math.min(100, this.stamina + (this.grounded ? 15 : 7) * dt);

    const speed = this.inWater ? 3.4 : sprint ? 8.6 : 5.4;
    const accel = this.grounded ? 12 : this.inWater ? 4 : 2.5;
    const k = Math.min(1, accel * dt);
    this.vel.x += (dx * speed - this.vel.x) * k;
    this.vel.z += (dz * speed - this.vel.z) * k;

    const jump = inp.key('Space');
    this.jumpCd -= dt;
    const lad = g.city.ladderAt(this.pos);
    this.ladder = null;
    if (lad) {
      // mirando hacia la escalera?
      const facing = (-sin) * (-lad.nx) + (-cos) * (-lad.nz);
      const feet = this.pos.y - 0.85;
      if (fz < 0 && facing > 0.2) {
        this.vel.y = 4.6;
        this.ladder = lad;
        if (feet < lad.y1 + 0.05) {
          // no alejarse de la escalera mientras se sube
          const into = this.vel.x * -lad.nx + this.vel.z * -lad.nz;
          if (into > 0) { this.vel.x -= -lad.nx * into; this.vel.z -= -lad.nz * into; }
        }
      } else if (!this.grounded) {
        this.ladder = lad;
        if (jump && this.jumpCd <= 0) {
          this.vel.y = 5; this.ext.x += lad.nx * 4; this.ext.z += lad.nz * 4; this.jumpCd = 0.4;
        } else this.vel.y = fz > 0 || (fz < 0 && facing <= 0.2) ? -3.5 : 0;
      }
    }
    if (!this.ladder) {
      if (this.inWater) {
        this.vel.y += -6 * dt;
        this.vel.y *= Math.exp(-2.5 * dt);
        if (jump) this.vel.y = Math.min(3.8, this.vel.y + 16 * dt);
        const f = g.water.flowAt(this.pos.x, this.pos.z, _flow);
        this.ext.x += (f.x - this.ext.x) * Math.min(1, dt * 2);
        this.ext.z += (f.z - this.ext.z) * Math.min(1, dt * 2);
      } else {
        this.vel.y -= 22 * dt;
        if (jump && this.grounded && this.jumpCd <= 0) {
          this.vel.y = 7.6; this.jumpCd = 0.3; this.grounded = false;
        }
      }
    }
    if (!this.inWater) {
      const dec = Math.exp(-dt * (this.grounded ? 5 : 0.7));
      this.ext.x *= dec; this.ext.z *= dec;
    }
    this.vel.y = Math.max(-55, Math.min(40, this.vel.y));

    const des = { x: (this.vel.x + this.ext.x) * dt, y: this.vel.y * dt, z: (this.vel.z + this.ext.z) * dt };
    this.ctrl.computeColliderMovement(this.collider, des, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, this.pred);
    const m = this.ctrl.computedMovement();
    const wasG = this.grounded;
    this.grounded = this.ctrl.computedGrounded();
    this.pos.x += m.x; this.pos.y += m.y; this.pos.z += m.z;
    this.body.setNextKinematicTranslation(this.pos);

    if (this.grounded && this.vel.y < 0) {
      const impact = -this.vel.y;
      if (!wasG && impact > 15 && !this.inWater) this.damage((impact - 15) * 6.5, 'fall');
      this.vel.y = -1;
    } else if (des.y > 0 && m.y < des.y * 0.3) {
      this.vel.y = Math.min(this.vel.y, 0);
    }

    if (this.grounded && moving) this.bob += dt * (sprint ? 13 : 9);
  }

  postStep(dt) {
    if (!this.alive) return;
    const g = this.g;
    if (this.driving) {
      // el jugador viaja dentro del auto: su posicion sigue al chasis
      const t = this.driving.body.translation();
      this.pos.set(t.x, t.y + 0.35, t.z);
      const wl = g.water.levelAt(t.x, t.z);
      this.inWater = wl > t.y - 0.3;
      this.headUnder = wl > t.y + 0.9;
    } else {
      if (this.pos.y < -20) { this.damage(999, 'void'); return; }
      // si un tornado te lanza fuera de los muros, vuelves al borde del mapa
      if (Math.abs(this.pos.x) > 66.6 || Math.abs(this.pos.z) > 66.6) {
        this.teleport({ x: Math.max(-63, Math.min(63, this.pos.x)), y: Math.max(this.pos.y, 1.6), z: Math.max(-63, Math.min(63, this.pos.z)) });
      }
    }

    if (this.headUnder) {
      this.oxygen = Math.max(0, this.oxygen - dt * 8.5);
      if (this.oxygen <= 0) this.damage(dt * 14, 'drown');
    } else {
      this.oxygen = Math.min(100, this.oxygen + dt * 30);
    }

    if (g.time - this.lastHurt > 6) this.health = Math.min(100, this.health + dt * 2.5);

    // golpes de escombros
    const own = this.driving ? this.driving.block : null;
    for (const b of g.city.active) {
      if (b.dead || b.hitT > g.time || b === own) continue;
      const t = b.body.translation();
      const dx = this.pos.x - t.x, dy = this.pos.y - t.y, dz = this.pos.z - t.z;
      const r = b.rad + 0.9;
      if (dx * dx + dy * dy + dz * dz > r * r) continue;
      const v = b.body.linvel();
      const sp = Math.hypot(v.x, v.y, v.z);
      if (sp < 5.5) continue;
      // distancia real a la caja (en espacio local)
      const rot = b.body.rotation();
      _q.set(rot.x, rot.y, rot.z, rot.w).invert();
      _v.set(dx, dy, dz).applyQuaternion(_q);
      const cx = Math.max(-b.hx, Math.min(b.hx, _v.x));
      const cy = Math.max(-b.hy, Math.min(b.hy, _v.y));
      const cz = Math.max(-b.hz, Math.min(b.hz, _v.z));
      const dist = Math.hypot(_v.x - cx, (_v.y - cy) * 0.55, _v.z - cz);
      if (dist > 0.7) continue;
      const mass = b.body.mass();
      const dmg = (sp - 5) * 2.6 * Math.min(3, Math.sqrt(mass) / 2);
      this.damage(Math.min(65, dmg), 'debris');
      b.hitT = g.time + 0.6;
      this.ext.x += v.x * 0.25; this.ext.z += v.z * 0.25;
    }
  }

  applyCamera(cam, shake) {
    cam.position.set(this.pos.x, this.pos.y + 0.65 + Math.sin(this.bob) * 0.05, this.pos.z).add(shake);
    cam.rotation.set(this.pitch, this.yaw, 0);
  }
}
