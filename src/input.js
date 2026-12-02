export class Input {
  constructor(game) {
    this.g = game;
    this.keys = new Set();
    addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (game.state === 'playing' && ['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement && game.state === 'playing') game.player.look(e.movementX, e.movementY);
    });
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement && game.state === 'playing') game.pause();
    });
    game.renderer.domElement.addEventListener('click', () => {
      if (game.state === 'playing' && !document.pointerLockElement) this.lock();
    });
  }

  key(c) { return this.keys.has(c); }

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
