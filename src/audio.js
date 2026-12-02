// Todo el sonido es sintetizado con WebAudio: no hay archivos de audio.
const GAIN = { wind: 0.75, rain: 0.32, rumble: 1.6, water: 0.9 };

export class AudioSys {
  constructor() {
    this.ctx = null;
    this.vol = 0.8;
    this.targets = { wind: 0, rain: 0, rumble: 0, water: 0 };
    this.applied = { wind: -1, rain: -1, rumble: -1, water: -1 };
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.vol;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp);
    comp.connect(ctx.destination);

    const sr = ctx.sampleRate, len = sr * 3;
    this.noise = ctx.createBuffer(1, len, sr);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.brown = ctx.createBuffer(1, len, sr);
    const b = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }

    this.loops = {
      wind: this.makeLoop(this.noise, [['bandpass', 520, 0.7]], true),
      rain: this.makeLoop(this.noise, [['highpass', 1300, 0.5], ['lowpass', 8000, 0.5]]),
      rumble: this.makeLoop(this.brown, [['lowpass', 150, 0.7]]),
      water: this.makeLoop(this.brown, [['lowpass', 800, 0.5]]),
    };
  }

  makeLoop(buf, filters, lfo = false) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    let node = src;
    for (const [type, f, q] of filters) {
      const fl = ctx.createBiquadFilter();
      fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      node.connect(fl); node = fl;
      if (lfo && type === 'bandpass') {
        const o = ctx.createOscillator(); o.frequency.value = 0.13;
        const og = ctx.createGain(); og.gain.value = 320;
        o.connect(og); og.connect(fl.frequency); o.start();
      }
    }
    const g = ctx.createGain(); g.gain.value = 0;
    node.connect(g); g.connect(this.master);
    src.start(0, Math.random() * 2);
    return { g };
  }

  setVolume(v) {
    this.vol = v;
    if (this.master) this.master.gain.value = v;
  }

  suspend(on) {
    if (!this.ctx) return;
    if (on) this.ctx.suspend(); else this.ctx.resume();
  }

  beginFrame() { for (const k in this.targets) this.targets[k] = 0; }
  want(k, v) { this.targets[k] = Math.max(this.targets[k], v); }

  endFrame() {
    if (!this.ctx) return;
    for (const k in this.loops) {
      const v = Math.min(1, this.targets[k]) * GAIN[k];
      if (Math.abs(v - this.applied[k]) > 0.01) {
        this.loops[k].g.gain.setTargetAtTime(v, this.ctx.currentTime, 0.3);
        this.applied[k] = v;
      }
    }
  }

  noiseBurst(t, dur, f0, f1, vol, buf = this.noise) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(f0, t); lp.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(lp); lp.connect(g); g.connect(this.master);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }

  tone(t, type, f0, f1, dur, vol) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  explosion(dist) {
    if (!this.ctx) return;
    const v = Math.min(1, 28 / (dist + 8));
    const t = this.ctx.currentTime + Math.min(0.6, dist / 340);
    this.noiseBurst(t, 2.2, 1400, 120, v * 1.1);
    this.tone(t, 'sine', 110, 28, 0.9, v * 0.9);
  }

  collapse(dist) {
    if (!this.ctx) return;
    const v = Math.min(0.9, 22 / (dist + 10));
    const t = this.ctx.currentTime + Math.min(0.5, dist / 340);
    this.noiseBurst(t, 2.8, 700, 80, v, this.brown);
    this.noiseBurst(t + 0.1, 1.2, 2500, 300, v * 0.35);
  }

  thunder(delay = 0.5) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    this.noiseBurst(t, 0.25, 4000, 900, 0.35);
    this.noiseBurst(t + 0.05, 3.5, 500, 60, 0.9, this.brown);
  }

  siren() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.13, t + 0.2);
    g.gain.setValueAtTime(0.13, t + 3.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3.8);
    o.frequency.setValueAtTime(420, t);
    for (let i = 0; i < 3; i++) {
      o.frequency.linearRampToValueAtTime(880, t + i * 1.25 + 0.65);
      o.frequency.linearRampToValueAtTime(420, t + i * 1.25 + 1.25);
    }
    o.connect(lp); lp.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + 3.9);
  }

  hurt() {
    if (!this.ctx) return;
    this.tone(this.ctx.currentTime, 'square', 190, 60, 0.18, 0.09);
  }

  click() {
    if (!this.ctx) return;
    this.tone(this.ctx.currentTime, 'sine', 900, 600, 0.06, 0.08);
  }

  success() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(t + i * 0.12, 'triangle', f, f, 0.35, 0.14));
  }

  death() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [392, 311.13, 233.08].forEach((f, i) => this.tone(t + i * 0.28, 'triangle', f, f * 0.97, 0.6, 0.14));
  }
}
