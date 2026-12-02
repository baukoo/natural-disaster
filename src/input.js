export class Input {
  constructor(game) {
    this.g = game;
    this.keys = new Set();
    this.pressed = new Set();
    this.wheel = 0;
    const locked = () => document.pointerLockElement && game.state === 'playing';
    addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (!e.repeat) this.pressed.add(e.code);
      if (game.state === 'playing' && ['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('mousedown', (e) => {
      if (!locked()) return;
      this.keys.add('Mouse' + e.button);
      this.pressed.add('Mouse' + e.button);
    });
    addEventListener('mouseup', (e) => this.keys.delete('Mouse' + e.button));
    addEventListener('wheel', (e) => { if (locked() && e.deltaY) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    addEventListener('contextmenu', (e) => { if (game.state === 'playing') e.preventDefault(); });
    addEventListener('mousemove', (e) => {
      if (!locked()) return;
      if (game.player.driving) game.vehicles.look(e.movementX, e.movementY);
      else game.player.look(e.movementX, e.movementY);
    });
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement) this.keys.delete('Mouse0');
      if (!document.pointerLockElement && game.state === 'playing') game.pause();
    });
    game.renderer.domElement.addEventListener('click', () => {
      if (game.state === 'playing' && !document.pointerLockElement) this.lock();
    });
  }

  key(c) { return this.keys.has(c); }

  // true solo en el cuadro en que se presiono
  hit(c) { return this.pressed.has(c); }

  endFrame() {
    this.pressed.clear();
    this.wheel = 0;
  }

  lock() {
    const el = this.g.renderer.domElement;
    try {
      const p = el.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch { /* el navegador puede negarlo; se reintenta con clic */ }
  }

  unlock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }
}
