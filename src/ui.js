import { settings, saveSettings, getBest } from './settings.js';

const $ = (id) => document.getElementById(id);
const SCREENS = ['menu', 'options', 'howto', 'pause', 'gameover'];

export class UI {
  constructor(game) {
    this.g = game;
    this.current = 'menu';
    this.optionsFrom = 'menu';
    this.hurtV = 0;
    this.last = {};
    this.bannerTimer = null;
    this.el = {
      hud: $('hud'), hp: $('hpbar'), hpNum: $('hpnum'), o2: $('o2bar'), o2Row: $('o2row'), st: $('stbar'),
      round: $('round'), phase: $('phase'), phaseBar: $('phasebar'), hint: $('hint'), score: $('scorenum'),
      vignette: $('vignette'), underwater: $('underwater'), exposed: $('exposed'), ladder: $('ladderhint'),
      banner: $('banner'), bTitle: $('bannerTitle'), bSub: $('bannerSub'), fade: $('fade'),
      best: $('bestnum'), goScore: $('goscore'), goBest: $('gobest'), goCause: $('deathcause'), clickHint: $('clickhint'),
      hotbar: $('hotbar'), mats: $('mats'), matsNum: $('matsnum'), buildHint: $('buildhint'), buildReason: $('buildreason'),
      prompt: $('prompt'), popups: $('popups'), carhud: $('carhud'), speed: $('speednum'), speedBar: $('speedbar'), speedfx: $('speedfx'),
      slots: [...document.querySelectorAll('#hotbar .slot')],
    };
    for (const s of this.el.slots) if (s.dataset.slot !== 'pick') s.classList.add('build');
    this.woodSvg = this.el.mats.querySelector('svg').outerHTML;

    if (!navigator.userAgent.includes('Electron')) document.querySelectorAll('.electron-only').forEach((e) => e.remove());

    document.querySelectorAll('[data-action]').forEach((b) => {
      b.addEventListener('click', () => { game.audio.click(); this.action(b.dataset.action); });
      b.addEventListener('mouseenter', () => game.audio.click && game.audio.ctx && game.audio.tone(game.audio.ctx.currentTime, 'sine', 1400, 1200, 0.03, 0.025));
    });

    // opciones
    const bind = (id, key, fmt, parse = Number) => {
      const input = $(id), out = $(id + 'Val');
      input.value = settings[key];
      const show = () => { if (out) out.textContent = fmt(settings[key]); };
      show();
      input.addEventListener('input', () => {
        settings[key] = input.type === 'checkbox' ? input.checked : parse(input.value);
        show(); saveSettings(); game.applySettings();
      });
      if (input.type === 'checkbox') input.checked = settings[key];
    };
    bind('optSens', 'sensitivity', (v) => v.toFixed(2));
    bind('optVol', 'volume', (v) => Math.round(v * 100) + '%');
    bind('optFov', 'fov', (v) => v + '°');
    bind('optQuality', 'quality', (v) => '', String);
    bind('optInvert', 'invertY', () => '');

    this.el.best.textContent = getBest();
  }

  action(a) {
    const g = this.g;
    switch (a) {
      case 'play': g.startGame(); break;
      case 'options': this.optionsFrom = this.current; this.show('options'); break;
      case 'back': this.show(this.optionsFrom); break;
      case 'howto': this.show('howto'); break;
      case 'menu': this.show('menu'); break;
      case 'resume': g.resume(); break;
      case 'mainmenu': g.toMenu(); break;
      case 'retry': g.startGame(); break;
      case 'quit': window.close(); break;
    }
  }

  show(name) {
    this.current = name;
    for (const s of SCREENS) $(s).classList.toggle('show', s === name);
  }

  hideScreens() {
    this.current = null;
    for (const s of SCREENS) $(s).classList.remove('show');
  }

  setHud(on) { this.el.hud.classList.toggle('show', on); }

  hurt(amount) { this.hurtV = Math.min(1, this.hurtV + amount / 22); }

  setExposed(on) {
    if (this.last.exposed === on) return;
    this.last.exposed = on;
    this.el.exposed.classList.toggle('show', on);
  }

  banner(title, sub, kind = 'info', dur = 4.5) {
    const b = this.el.banner;
    this.el.bTitle.textContent = title;
    this.el.bSub.textContent = sub || '';
    b.className = '';
    void b.offsetWidth;
    b.className = 'show ' + kind;
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => b.classList.remove('show'), dur * 1000);
  }

  fade(on) { this.el.fade.classList.toggle('show', on); }

  hideBanner() {
    clearTimeout(this.bannerTimer);
    this.el.banner.classList.remove('show');
  }

  matsChanged(delta) {
    const m = this.el.mats;
    m.classList.remove('flash');
    void m.offsetWidth;
    m.classList.add('flash');
    if (delta > 0) this.popup(`+${delta}`);
  }

  popup(text) {
    const d = document.createElement('div');
    d.className = 'pop';
    d.style.left = `${24 + Math.random() * 20}px`;
    d.innerHTML = `${this.woodSvg}<span>${text}</span>`;
    this.el.popups.appendChild(d);
    setTimeout(() => d.remove(), 950);
  }

  toggle(key, el, cls, on) {
    if (this.last[key] === on) return;
    this.last[key] = on;
    el.classList.toggle(cls, on);
  }

  setText(key, el, txt) {
    if (this.last[key] === txt) return;
    this.last[key] = txt;
    el.textContent = txt;
  }

  setWidth(key, el, pct) {
    const v = Math.round(pct * 10) / 10;
    if (this.last[key] === v) return;
    this.last[key] = v;
    el.style.width = v + '%';
  }

  gameOver(score, best, cause, isRecord) {
    this.el.goScore.textContent = score;
    this.el.goBest.textContent = isRecord ? '¡NUEVO RÉCORD!' : `Récord: ${best}`;
    this.el.goBest.classList.toggle('record', isRecord);
    this.el.goCause.textContent = cause;
    this.el.best.textContent = best;
    this.show('gameover');
  }

  update(dt) {
    const g = this.g, p = g.player, e = this.el;
    this.hurtV = Math.max(0, this.hurtV - dt * 0.9);
    const low = p.alive && p.health < 30 ? (0.25 + 0.15 * Math.sin(g.time * 6)) : 0;
    const vig = Math.min(1, this.hurtV + low);
    if (Math.abs((this.last.vig ?? -1) - vig) > 0.01) { this.last.vig = vig; e.vignette.style.opacity = vig.toFixed(2); }
    const under = g.camUnderwater;
    if (this.last.under !== under) { this.last.under = under; e.underwater.classList.toggle('show', under); }

    if (!e.hud.classList.contains('show')) return;
    this.setWidth('hp', e.hp, p.health);
    this.setText('hpn', e.hpNum, Math.ceil(p.health));
    this.setWidth('o2', e.o2, p.oxygen);
    const o2vis = p.oxygen < 99.5;
    if (this.last.o2vis !== o2vis) { this.last.o2vis = o2vis; e.o2Row.classList.toggle('show', o2vis); }
    this.setWidth('st', e.st, p.stamina);
    e.hp.classList.toggle('low', p.health < 30);

    this.setText('round', e.round, `RONDA ${g.round}`);
    this.setText('score', e.score, String(g.survived));
    let phase = '', hint = '';
    if (g.phase === 'intermission') { phase = `PRÓXIMO DESASTRE EN ${Math.ceil(g.phaseTime)}`; hint = 'Explora y elige dónde refugiarte'; }
    else if (g.phase === 'disaster') { phase = `${g.disasters.map((d) => d.info.name).join(' + ')} — ${Math.ceil(g.phaseTime)}s`; hint = g.disasters.map((d) => d.info.hint).join('  ·  '); }
    else if (g.phase === 'aftermath') { phase = 'DESPEJADO'; hint = 'Preparando la siguiente ronda…'; }
    this.setText('phase', e.phase, phase);
    this.setText('hint', e.hint, hint);
    this.setWidth('pbar', e.phaseBar, g.phaseDur > 0 ? (g.phaseTime / g.phaseDur) * 100 : 0);
    const danger = g.phase === 'disaster';
    if (this.last.danger !== danger) { this.last.danger = danger; e.hud.classList.toggle('danger', danger); }
    const lad = !p.driving && (!!p.ladder || (p.alive && !!g.city.ladderAt(p.pos)));
    if (this.last.lad !== lad) { this.last.lad = lad; e.ladder.classList.toggle('show', lad); }

    // construccion
    const b = g.builder, v = g.vehicles;
    const onFoot = g.state === 'playing' && p.alive && !p.driving;
    this.toggle('hotbar', e.hotbar, 'show', onFoot);
    const active = b.mode === 'pick' ? 'pick' : b.piece;
    if (this.last.slot !== active) {
      this.last.slot = active;
      for (const s of e.slots) s.classList.toggle('active', s.dataset.slot === active);
    }
    this.setText('mats', e.matsNum, String(b.mats));
    this.toggle('matsLow', e.mats, 'low', b.mats < 10);
    const building = onFoot && b.mode === 'build';
    this.toggle('bhint', e.buildHint, 'show', building);
    const reason = building && b.target && !b.target.ok ? b.target.reason : '';
    this.setText('breason', e.buildReason, reason);
    this.toggle('breasonShow', e.buildReason, 'show', !!reason);
    this.toggle('prompt', e.prompt, 'show', onFoot && !!v.near);

    // auto
    const driving = !!p.driving && p.alive;
    this.toggle('car', e.carhud, 'show', driving);
    if (driving) {
      const kmh = Math.round(Math.abs(p.driving.speed) * 3.6);
      this.setText('speed', e.speed, String(kmh));
      this.setWidth('sbar', e.speedBar, Math.min(100, (kmh / 160) * 100));
    }
    const fx = driving ? Math.max(0, Math.min(0.9, (Math.abs(p.driving.speed) - 12) / 14)) : 0;
    if (Math.abs((this.last.sfx ?? -1) - fx) > 0.02) { this.last.sfx = fx; e.speedfx.style.opacity = fx.toFixed(2); }
    const needClick = g.state === 'playing' && !document.pointerLockElement;
    if (this.last.click !== needClick) { this.last.click = needClick; e.clickHint.classList.toggle('show', needClick); }
  }
}
