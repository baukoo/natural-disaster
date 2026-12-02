// Autoprueba (solo se carga con ?selftest): ejercita suelo, autos, construccion, pico y desastres.
// Todo sale por consola; las lineas "[shot] nombre" hacen que Electron guarde una captura.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const f2 = (n) => Number(n).toFixed(2);

export async function run(g) {
  const log = (...a) => console.log('[test]', ...a);
  let errors = 0, fails = 0;
  addEventListener('error', (e) => { errors++; console.log(`[error] ${e.message} @ ${e.filename}:${e.lineno}`); });
  addEventListener('unhandledrejection', (e) => { errors++; console.log(`[error] ${e.reason && e.reason.stack}`); });
  g.pause = () => {}; // la ventana de prueba puede perder el foco: no pausar

  const held = new Set();
  const origKey = g.input.key.bind(g.input);
  g.input.key = (c) => held.has(c) || origKey(c);
  const hold = async (keys, ms) => { keys.forEach((k) => held.add(k)); await sleep(ms); keys.forEach((k) => held.delete(k)); };
  const tap = async (code, wait = 250) => { g.input.pressed.add(code); await sleep(wait); };
  const shot = async (name) => { console.log(`[shot] ${name}`); await sleep(700); };
  const noDisasters = () => { g.phase = 'intermission'; g.phaseTime = 9999; };
  const check = (name, ok, extra = '') => { if (!ok) fails++; log(`${ok ? 'OK  ' : 'FAIL'} ${name} ${extra}`); };

  try {
    await sleep(1500);
    g.startGame();
    noDisasters();
    await sleep(800);
    const p = g.player, B = g.builder, V = g.vehicles;
    const where = () => `pos=(${f2(p.pos.x)},${f2(p.pos.y)},${f2(p.pos.z)})`;

    // ---------------- SUELO ----------------
    const heights = [];
    for (const [x, z] of [[2, 2], [-14, -2], [30.5, 30.5], [2, 2], [-50, 6], [41, -9]]) {
      p.teleport({ x, y: 1.2, z });
      await sleep(1200);
      heights.push(p.pos.y);
    }
    check('el jugador no se hunde', heights.every((y) => y > 0.8), heights.map(f2).join(' '));
    p.teleport({ x: -15, y: 1.2, z: 0.3, yaw: -Math.PI / 2 });
    await sleep(500);
    await hold(['KeyW'], 3000);
    check('caminar cruzando uniones del suelo', p.pos.x > -3 && Math.abs(p.pos.y - 0.88) < 0.1, where());

    // ---------------- AUTO ----------------
    const onRoad = (v) => [-30, 0, 30].some((c) => Math.abs(Math.abs(v - c) - 2.4) < 0.1);
    const car = g.city.blocks.find((b) => b.kind === 'car' && !b.freed && (onRoad(b.p.x) || onRoad(b.p.z)) && Math.abs(b.p.x) < 50 && Math.abs(b.p.z) < 50)
      || g.city.blocks.find((b) => b.kind === 'car' && !b.freed);
    p.teleport({ x: car.p.x + 1.5, y: 1.3, z: car.p.z + 2.6 });
    await sleep(400);
    check('auto cercano detectado', !!V.near);
    await tap('KeyE', 400);
    check('subir al auto', !!p.driving && !p.collider.isEnabled());
    const v = p.driving;
    // pista despejada: se quita todo en 50 m alrededor del centro y se pone el auto mirando a +x
    for (const b of [...g.city.blocks]) if (!b.dead && b !== v.block && Math.hypot(b.p.x, b.p.z) < 50) g.city.remove(b);
    v.body.setTranslation({ x: -32, y: 1.2, z: 0 }, true);
    v.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    v.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    v.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    await sleep(1200);
    const t0 = { ...v.body.translation() };
    check('suspension apoyada', [0, 1, 2, 3].every((i) => v.ctrl.wheelIsInContact(i)), `y=${f2(t0.y)}`);
    await hold(['KeyW'], 2500);
    const t1 = v.body.translation();
    const moved = Math.hypot(t1.x - t0.x, t1.z - t0.z);
    check('acelera', v.speed * 3.6 > 30 && moved > 15, `vel=${(v.speed * 3.6).toFixed(0)}km/h avanzo=${moved.toFixed(1)}m hp=${p.health.toFixed(0)}`);
    await shot('auto_manejando');
    const y0 = V.carYaw(v, 0);
    await hold(['KeyW', 'KeyA'], 1000);
    const dy = Math.atan2(Math.sin(V.carYaw(v, 0) - y0), Math.cos(V.carYaw(v, 0) - y0));
    check('gira a la izquierda', dy > 0.25, `giro=${f2(dy)}rad`);
    const sp = [];
    held.add('KeyS');
    for (let i = 0; i < 8; i++) { await sleep(200); sp.push((v.speed * 3.6).toFixed(0)); }
    held.delete('KeyS');
    check('frena suave y se detiene', Number(sp[0]) > 20 && Number(sp[sp.length - 1]) < 8, `km/h cada 0.2s: ${sp.join(' ')}`);
    await hold(['KeyS'], 1200);
    check('reversa', v.speed < -1, `vel=${(v.speed * 3.6).toFixed(0)}km/h`);
    await hold(['KeyW'], 1200);
    await hold(['KeyW', 'ShiftLeft'], 1800);
    check('turbo', v.speed * 3.6 > 50, `vel=${(v.speed * 3.6).toFixed(0)}km/h stamina=${p.stamina.toFixed(0)}`);
    await shot('auto_turbo');
    await hold(['KeyW', 'KeyD', 'Space'], 900);
    check('derrape sin errores', errors === 0, `vel=${(v.speed * 3.6).toFixed(0)}km/h`);
    await hold(['KeyS'], 2500);
    const tt = v.body.translation();
    v.body.setTranslation({ x: tt.x, y: tt.y + 1.5, z: tt.z }, true);
    v.body.setRotation({ x: 1, y: 0, z: 0, w: 0 }, true);
    await sleep(1500);
    await tap('KeyR', 1500);
    const r = v.body.rotation();
    const upY = 1 - 2 * (r.x * r.x + r.z * r.z);
    check('enderezar con R', upY > 0.9, `up.y=${f2(upY)}`);
    await tap('KeyE', 400);
    check('bajar del auto', !p.driving && p.collider.isEnabled(), where());
    await sleep(1000);
    check('jugador parado tras bajar', p.pos.y > 0.8 && p.pos.y < 3, where());

    // ---------------- CONSTRUCCION ----------------
    noDisasters();
    g.city.generate(); // ciudad nueva (la pista despejada ya no sirve)
    g.builder.reset();
    await sleep(300);
    const m0 = B.mats;
    p.teleport({ x: 2, y: 1.2, z: 2, yaw: -Math.PI / 2 }); // centro de una interseccion, mirando a +x
    p.pitch = 0;
    await sleep(600);
    B.select('wall');
    await sleep(250);
    check('pared delante (x=4)', B.target && B.target.ok && B.target.key === 'wz:1:0:0', `${B.target && B.target.key} ${B.target && B.target.reason} ${where()}`);
    await tap('Mouse0', 300);
    B.select('floor');
    await sleep(250);
    check('piso delante', B.target && B.target.ok && B.target.key === 'f:1:0:0', `${B.target && B.target.key} ${B.target && B.target.reason}`);
    await tap('Mouse0', 300);
    p.yaw = Math.PI; // mirando a +z
    B.select('ramp');
    await sleep(250);
    check('rampa delante', B.target && B.target.ok && B.target.key === 'r:0:0:1', `${B.target && B.target.key} ${B.target && B.target.reason}`);
    await tap('Mouse0', 300);
    check('se colocaron 3 piezas', B.pieces.size === 3, `piezas=${B.pieces.size} madera ${m0}->${B.mats}`);
    await shot('construccion_basica');

    // subir corriendo y construyendo rampas (como en Fortnite)
    const yStart = p.pos.y;
    held.add('Mouse0');
    await hold(['KeyW'], 4500);
    held.delete('Mouse0');
    check('ramp rush sube', p.pos.y > yStart + 6, `y ${f2(yStart)} -> ${f2(p.pos.y)} piezas=${B.pieces.size}`);
    p.yaw += Math.PI * 0.8;
    p.pitch = -0.45;
    await sleep(300);
    await shot('ramp_rush');
    p.pitch = 0;

    // pieza en el aire sin apoyo
    p.teleport({ x: -18, y: 1.2, z: 2, yaw: -Math.PI / 2 });
    p.pitch = 0.9;
    B.select('floor');
    await sleep(400);
    check('piso en el aire pide apoyo', B.target && !B.target.ok, `${B.target && B.target.reason}`);
    p.pitch = 0;

    // derrumbe estructural: quitar la rampa de abajo hace caer las de arriba
    const ramps = [...B.pieces.values()].filter((b) => b.piece.type === 'ramp').sort((a, b) => a.piece.k - b.piece.k);
    const before = B.pieces.size;
    if (ramps.length) g.city.remove(ramps[0]);
    await sleep(500);
    const fallen = g.city.blocks.filter((b) => b.kind === 'built' && b.freed).length;
    check('derrumbe estructural', fallen >= 1, `piezas ${before} -> ${B.pieces.size}, cayendo=${fallen}`);
    await sleep(800);
    await shot('derrumbe');

    // ---------------- PICO ----------------
    const tree = g.city.blocks.find((b) => b.kind === 'tree' && !b.freed && !b.dead && Math.abs(b.p.x) < 55 && Math.abs(b.p.z) < 55);
    B.mode = 'pick';
    p.teleport({ x: tree.p.x + 1.5, y: 1.3, z: tree.p.z, yaw: Math.PI / 2 });
    p.pitch = 0;
    await sleep(600);
    const mm = B.mats;
    for (let i = 0; i < 3; i++) await tap('Mouse0', 600);
    check('pico da madera', B.mats > mm, `madera ${mm} -> ${B.mats}`);
    check('arbol talado', tree.freed, `golpes restantes=${tree.hp}`);
    await shot('pico');

    // ---------------- DESASTRES con construcciones y autos ----------------
    p.teleport({ x: 2, y: 1.2, z: -10, yaw: 0 });
    for (const id of ['tornado', 'meteors', 'acid', 'earthquake', 'tsunami', 'flood']) {
      g.lastIds = ['tornado', 'earthquake', 'flood', 'meteors', 'acid', 'tsunami'].filter((x) => x !== id);
      g.phase = 'intermission'; g.phaseTime = 0.01;
      if (!p.alive) { g.state = 'playing'; p.spawn(g.randomSpawn()); }
      p.health = 100;
      await sleep(6000);
      check(`desastre ${id} sin errores`, errors === 0, `vivo=${p.alive} dinamicos=${g.city.active.length} piezas=${B.pieces.size}`);
      if (id === 'tornado') await shot('tornado_con_construcciones');
    }
    if (!p.alive) { g.state = 'playing'; p.spawn(g.randomSpawn()); }
    p.health = 100;
    g.phase = 'disaster'; g.phaseTime = 0.01;
    for (let i = 0; i < 10 && g.round < 2; i++) await sleep(1000);
    await sleep(300);
    check('siguiente ronda', g.round === 2 && g.phase === 'intermission', `ronda=${g.round} fase=${g.phase} piezas=${B.pieces.size} madera=${B.mats}`);
    // pantallas del menu
    g.toMenu();
    await sleep(1500);
    g.ui.show('howto');
    await shot('como_jugar');
    g.ui.show('menu');
    await shot('menu');
  } catch (e) {
    errors++;
    console.log('[error] ' + (e && e.stack));
  }
  console.log(`[done] fallas=${fails} errores=${errors}`);
}
