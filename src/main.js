import './style.css';
import RAPIER from '@dimforge/rapier3d-compat';
import { Game } from './game.js';

async function boot() {
  await RAPIER.init();
  const game = new Game(RAPIER);
  window.__game = game;
  document.getElementById('loading').classList.add('gone');

  const params = new URLSearchParams(location.search);
  if (params.has('selftest')) import('./selftest.js').then((m) => m.run(game));

  // modo benchmark (npm run bench): reporta GPU y FPS por consola
  if (params.has('bench') || params.has('selftest')) {
    const gl = game.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    console.log('[bench] gpu=' + (ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '?'));
    let frames = 0;
    const tick = () => { frames++; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    setInterval(() => {
      console.log(`[bench] fps=${frames / 2} calls=${game.renderer.info.render.calls} demo=${game.disasters.map((d) => d.id)} dinamicos=${game.city.active.length}`);
      frames = 0;
    }, 2000);
  }
}

boot().catch((err) => {
  console.error(err);
  const l = document.getElementById('loading');
  l.querySelector('p').textContent = 'Error al iniciar: ' + err.message;
});
