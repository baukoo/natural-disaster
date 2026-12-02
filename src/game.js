import * as THREE from 'three';
import { makeTextures } from './textures.js';
import { particleUniforms, Rain } from './particles.js';
import { Effects } from './effects.js';
import { Atmosphere } from './atmosphere.js';
import { City } from './city.js';
import { Water } from './water.js';
import { Player } from './player.js';
import { pickDisasters, createDisaster } from './disasters.js';
import { AudioSys } from './audio.js';
import { UI } from './ui.js';
import { Input } from './input.js';
import { Vehicles } from './vehicles.js';
import { Builder } from './builder.js';
import { settings, getBest, setBest } from './settings.js';

const DEATH_CAUSES = {
  tornado: 'El tornado te llevó volando.',
  debris: 'Te aplastaron los escombros.',
  fall: 'La caída fue demasiado alta.',
  drown: 'Te ahogaste.',
  meteor: 'Un meteorito cayó demasiado cerca.',
  acid: 'La lluvia ácida te disolvió.',
  tsunami: 'La ola te arrastró.',
  crash: 'Chocaste demasiado fuerte.',
  void: 'Saliste disparado del mapa.',
};

const ROUND_MATS = 150;

const QUALITY = {
  baja: { pr: 0.75, shadows: false, size: 1024 },
  media: { pr: 1, shadows: true, size: 2048 },
  alta: { pr: 1.5, shadows: true, size: 4096 },
};

const _shake = new THREE.Vector3();
const _look = new THREE.Vector3();

export class Game {
  constructor(R) {
    this.R = R;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    document.getElementById('app').appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(settings.fov, innerWidth / innerHeight, 0.1, 1500);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.tex = makeTextures();
    this.physics = new R.World({ x: 0, y: -9.81, z: 0 });

    this.time = 0;
    this.state = 'menu';
    this.phase = 'intermission';
    this.phaseTime = 0;
    this.phaseDur = 1;
    this.round = 0;
    this.survived = 0;
    this.disasters = [];
    this.lastIds = [];
    this.shake = 0;
    this.camUnderwater = false;
    this.rainWant = 0;
    this.rainColor = 0xbfd4ff;
    this.deathTimer = 0;
    this.demoTimer = 0;
    this.transitioning = false;
    this.wind = new THREE.Vector3(4, 0, 2);

    this.audio = new AudioSys();
    this.atmo = new Atmosphere(this);
    this.effects = new Effects(this);
    this.rain = new Rain(this.scene);
    this.water = new Water(this);
    this.city = new City(this);
    this.player = new Player(this);
    this.vehicles = new Vehicles(this);
    this.builder = new Builder(this);
    this.ui = new UI(this);
    this.input = new Input(this);

    this.applySettings();
    this.city.generate();
    this.startDemo();

    addEventListener('resize', () => this.resize());
    this.resize();
    let last = performance.now();
    this.clock = { getDelta: () => { const n = performance.now(); const d = (n - last) / 1000; last = n; return d; } };
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ---------- ajustes ----------
  applySettings() {
    const q = QUALITY[settings.quality] || QUALITY.alta;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pr));
    const sun = this.atmo.sun;
    const changed = this.renderer.shadowMap.enabled !== q.shadows || sun.shadow.mapSize.x !== q.size;
    this.renderer.shadowMap.enabled = q.shadows;
    sun.castShadow = q.shadows;
    sun.shadow.mapSize.set(q.size, q.size);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    if (changed) this.scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
    this.camera.fov = settings.fov;
    this.camera.updateProjectionMatrix();
    this.audio.setVolume(settings.volume);
    this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.builder?.resize();
    particleUniforms.uScale.value = (h * this.renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2));
  }

  // ---------- helpers usados por los desastres ----------
  playerActive() { return this.state === 'playing' && this.player.alive; }
  addShake(v) { this.shake = Math.max(this.shake, v); }
  wantRain(v, color = 0xbfd4ff) {
    if (v >= this.rainWant) { this.rainWant = v; this.rainColor = color; }
  }

  // ---------- flujo del juego ----------
  endDisasters() {
    for (const d of this.disasters) d.end();
    this.disasters = [];
  }

  startDemo() {
    this.endDisasters();
    this.city.generate();
    this.water.reset();
    this.effects.clear();
    const ids = ['tornado', 'meteors', 'earthquake', 'tsunami'];
    const forced = new URLSearchParams(location.search).get('demo');
    const id = forced && createDisaster.ids.includes(forced) ? forced : ids[Math.floor(Math.random() * ids.length)];
    this.disasters = [createDisaster(id, this, 1.2, 40)];
    this.disasters[0].start();
    this.atmo.setPreset(id);
    this.demoTimer = 38;
  }

  startGame() {
    this.audio.init();
    this.audio.suspend(false);
    this.endDisasters();
    this.atmo.setPreset('clear', true);
    this.water.reset();
    this.effects.clear();
    this.city.generate();
    this.builder.newGame();
    this.round = 1;
    this.survived = 0;
    this.lastIds = [];
    this.player.spawn(this.randomSpawn());
    this.state = 'playing';
    this.phase = 'intermission';
    this.phaseTime = this.phaseDur = 20;
    this.transitioning = false;
    this.ui.hideScreens();
    this.ui.setHud(true);
    this.ui.fade(false);
    this.input.lock();
    this.ui.banner('RONDA 1', 'Construye con [Q] · Maneja autos con [E] · El primer desastre llega pronto', 'info', 5);
  }

  randomSpawn() {
    const s = this.city.spawns[Math.floor(Math.random() * this.city.spawns.length)];
    return { x: s.x, y: 1.6, z: s.z, yaw: s.yaw };
  }

  beginDisaster() {
    this.endDisasters();
    const ids = pickDisasters(this.round, this.lastIds);
    this.lastIds = ids;
    const intensity = 1 + (this.round - 1) * 0.15;
    const dur = Math.round(42 + Math.min(this.round, 10) * 1.8);
    this.disasters = ids.map((id) => createDisaster(id, this, intensity, dur));
    for (const d of this.disasters) d.start();
    this.atmo.setPreset(ids[0]);
    this.phase = 'disaster';
    this.phaseTime = this.phaseDur = dur;
    this.audio.siren();
    const names = this.disasters.map((d) => d.info.name).join(' + ');
    this.ui.banner(names, this.disasters[0].info.hint, 'danger', 5);
  }

  finishDisaster() {
    this.endDisasters();
    this.atmo.setPreset('clear');
    this.water.recede();
    this.phase = 'aftermath';
    this.phaseTime = this.phaseDur = 6;
    if (this.player.alive) {
      this.survived++;
      this.player.heal(40);
      this.builder.addMats(ROUND_MATS);
      this.ui.banner('¡SOBREVIVISTE!', `${this.survived} ${this.survived === 1 ? 'desastre superado' : 'desastres superados'} · +${ROUND_MATS} de madera`, 'good', 4);
      this.audio.success();
    }
  }

  nextRound() {
    this.transitioning = true;
    this.ui.fade(true);
    setTimeout(() => {
      if (this.state !== 'playing' && this.state !== 'paused') { this.transitioning = false; return; }
      this.city.generate();
      this.effects.clear();
      this.water.reset();
      this.player.teleport(this.randomSpawn());
      this.round++;
      this.phase = 'intermission';
      this.phaseTime = this.phaseDur = 15;
      this.transitioning = false;
      this.ui.fade(false);
      this.ui.banner(`RONDA ${this.round}`, this.round >= 6 ? 'Cuidado: ahora pueden venir dos desastres a la vez' : 'La ciudad fue reconstruida. Prepárate.', 'info');
    }, 700);
  }

  onPlayerDeath(cause) {
    this.state = 'dead';
    this.deathTimer = 2.6;
    this.deathCause = DEATH_CAUSES[cause] || 'No lo lograste.';
    this.audio.death();
    this.ui.setExposed(false);
    this.input.unlock();
  }

  showGameOver() {
    const best = getBest();
    const record = this.survived > best;
    if (record) setBest(this.survived);
    this.ui.setHud(false);
    this.ui.hideBanner();
    this.ui.gameOver(this.survived, Math.max(best, this.survived), this.deathCause, record);
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.ui.show('pause');
    this.audio.suspend(true);
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.ui.hideScreens();
    this.audio.suspend(false);
    this.input.lock();
  }

  toMenu() {
    this.state = 'menu';
    this.player.park();
    this.ui.setHud(false);
    this.ui.setExposed(false);
    this.ui.hideBanner();
    this.ui.show('menu');
    this.ui.fade(false);
    this.audio.suspend(false);
    this.input.unlock();
    this.atmo.setPreset('clear', true);
    this.startDemo();
  }

  updatePhase(dt) {
    if (this.state === 'menu') {
      this.demoTimer -= dt;
      if (this.demoTimer <= 0) this.startDemo();
      return;
    }
    if (this.state === 'dead') {
      this.deathTimer -= dt;
      if (this.deathTimer <= 0 && this.deathTimer > -100) { this.deathTimer = -1000; this.showGameOver(); }
      return;
    }
    if (this.state !== 'playing' || this.transitioning) return;
    this.phaseTime -= dt;
    if (this.phase === 'intermission' && this.phaseTime <= 0) this.beginDisaster();
    else if (this.phase === 'disaster' && this.phaseTime <= 0) this.finishDisaster();
    else if (this.phase === 'aftermath' && this.phaseTime <= 0) this.nextRound();
  }

  // ---------- agua sobre escombros ----------
  applyWater(dt) {
    const w = this.water;
    if (!w.active()) return;
    for (const b of this.city.active) {
      if (b.dead) continue;
      const t = b.body.translation();
      const wl = w.levelAt(t.x, t.z);
      const bottom = t.y - b.hy;
      if (wl <= bottom) continue;
      const frac = Math.min(1, (wl - bottom) / (2 * b.hy));
      const m = b.body.mass();
      const vol = 8 * b.hx * b.hy * b.hz;
      const v = b.body.linvel();
      const f = w.flowAt(t.x, t.z);
      const up = 9.81 * vol * frac;
      b.body.applyImpulse({
        x: (f.x - v.x) * m * 1.2 * dt * frac,
        y: (up - v.y * m * 1.0 * frac) * dt,
        z: (f.z - v.z) * m * 1.2 * dt * frac,
      }, true);
    }
  }

  // ---------- acciones del jugador (teclas de un toque) ----------
  handleActions() {
    const inp = this.input, p = this.player, v = this.vehicles, b = this.builder;
    if (!p.alive) return;
    if (inp.hit('KeyE')) {
      if (p.driving) v.exit();
      else if (v.near) v.enter(v.near);
    }
    if (p.driving) {
      if (inp.hit('KeyR')) v.flip();
      if (inp.hit('KeyH')) this.audio.horn();
      return;
    }
    if (inp.hit('KeyQ')) b.toggle();
    if (inp.hit('Digit1')) b.select('wall');
    if (inp.hit('Digit2')) b.select('floor');
    if (inp.hit('Digit3')) b.select('ramp');
    if (inp.wheel) b.cycle(inp.wheel);
    if (inp.hit('KeyR')) b.rotate();
    if (inp.hit('Mouse0')) b.primary();
  }

  // ---------- bucle ----------
  frame() {
    const dt = Math.min(0.05, this.clock.getDelta());
    if (this.state === 'paused') {
      this.renderer.render(this.scene, this.camera);
      this.builder.renderViewModel(this.renderer);
      this.input.endFrame();
      return;
    }
    this.time += dt;
    this.audio.beginFrame();
    this.rainWant = 0;
    this.audio.want('wind', 0.06);

    const playing = this.state === 'playing';
    if (playing) {
      this.vehicles.near = this.player.driving || !this.player.alive ? null : this.vehicles.nearest();
      this.handleActions();
      this.player.update(dt);
    }
    this.vehicles.update(dt);
    this.updatePhase(dt);
    for (const d of this.disasters) d.update(dt);
    this.applyWater(dt);

    this.physics.timestep = Math.max(1 / 240, dt);
    this.physics.step();
    this.city.sync();
    this.vehicles.postStep(dt);
    if (this.state === 'playing') this.player.postStep(dt);
    this.builder.update(dt);

    this.water.update(dt, this.time);
    this.effects.update(dt);
    this.updateCamera(dt);

    const cam = this.camera.position;
    this.camUnderwater = this.water.mesh.visible && cam.y < this.water.levelAt(cam.x, cam.z);
    this.atmo.update(dt, cam, this.camUnderwater);
    this.rain.target = this.rainWant;
    this.rain.targetColor.set(this.rainColor);
    const sheltered = this.rain.intensity > 0.02 && this.state === 'playing' && this.player.alive && !this.player.driving && this.player.sheltered();
    this.rain.update(dt, cam, sheltered, this.wind);
    this.audio.want('rain', this.rain.intensity * (sheltered ? 0.45 : 0.8));
    if (this.camUnderwater) this.audio.want('water', 0.6);
    this.audio.endFrame();
    this.ui.update(dt);

    this.renderer.render(this.scene, this.camera);
    this.builder.renderViewModel(this.renderer);
    this.input.endFrame();
  }

  updateCamera(dt) {
    const cam = this.camera;
    this.shake *= Math.exp(-dt * 4);
    const s = this.shake;
    _shake.set((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
    if (this.state === 'menu') {
      const a = this.time * 0.05;
      cam.position.set(Math.cos(a) * 92, 40 + Math.sin(this.time * 0.13) * 6, Math.sin(a) * 92).add(_shake);
      _look.set(0, 6, 0);
      cam.lookAt(_look);
    } else if (this.state === 'dead') {
      const p = this.player.pos;
      cam.position.lerp(_look.set(p.x, Math.max(p.y + 4, 1), p.z), Math.min(1, dt * 0.8));
      cam.rotation.x += (-0.9 - cam.rotation.x) * Math.min(1, dt * 1.5);
      cam.rotation.z += (0.25 - cam.rotation.z) * Math.min(1, dt);
    } else if (this.player.driving) {
      this.vehicles.applyCamera(cam, dt, _shake);
    } else {
      this.player.applyCamera(cam, _shake);
    }
  }
}
