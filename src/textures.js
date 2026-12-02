import * as THREE from 'three';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function noise(ctx, w, h, amt) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amt;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

function tex(c, repeat = true, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function facade(wall, glass, frame) {
  const [c, x] = canvas(128, 128);
  x.fillStyle = wall; x.fillRect(0, 0, 128, 128);
  noise(x, 128, 128, 16);
  // marco de la ventana
  x.fillStyle = frame; x.fillRect(30, 22, 68, 74);
  // vidrio con degradado
  const g = x.createLinearGradient(34, 26, 94, 92);
  g.addColorStop(0, glass[0]); g.addColorStop(1, glass[1]);
  x.fillStyle = g; x.fillRect(34, 26, 60, 66);
  // reflejo
  x.fillStyle = 'rgba(255,255,255,0.18)';
  x.beginPath(); x.moveTo(40, 92); x.lineTo(60, 26); x.lineTo(72, 26); x.lineTo(52, 92); x.fill();
  // parteluz y alfeizar
  x.fillStyle = frame; x.fillRect(62, 26, 4, 66); x.fillRect(34, 56, 60, 3);
  x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(26, 96, 76, 6);
  // linea de piso
  x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(0, 124, 128, 4);
  return tex(c);
}

export function makeTextures() {
  const t = {};

  // pasto
  let [c, x] = canvas(256, 256);
  x.fillStyle = '#56813a'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5000; i++) {
    x.fillStyle = `hsl(${85 + Math.random() * 35},${35 + Math.random() * 25}%,${22 + Math.random() * 22}%)`;
    x.fillRect(Math.random() * 256, Math.random() * 256, 2, 2 + Math.random() * 3);
  }
  t.grass = tex(c);

  // asfalto con linea central discontinua (a lo largo de V)
  [c, x] = canvas(256, 256);
  x.fillStyle = '#3b3c40'; x.fillRect(0, 0, 256, 256);
  noise(x, 256, 256, 26);
  x.fillStyle = '#e2bf3c';
  for (let y = 0; y < 256; y += 64) x.fillRect(124, y + 10, 8, 34);
  x.fillStyle = '#d8d8d8'; x.fillRect(8, 0, 5, 256); x.fillRect(243, 0, 5, 256);
  t.road = tex(c);

  // asfalto liso
  [c, x] = canvas(128, 128);
  x.fillStyle = '#3b3c40'; x.fillRect(0, 0, 128, 128);
  noise(x, 128, 128, 26);
  t.asphalt = tex(c);

  // vereda
  [c, x] = canvas(128, 128);
  x.fillStyle = '#a19e95'; x.fillRect(0, 0, 128, 128);
  noise(x, 128, 128, 22);
  x.fillStyle = 'rgba(0,0,0,0.22)';
  for (let i = 0; i < 128; i += 32) { x.fillRect(i, 0, 2, 128); x.fillRect(0, i, 128, 2); }
  t.sidewalk = tex(c);

  // concreto
  [c, x] = canvas(128, 128);
  x.fillStyle = '#8f8e8a'; x.fillRect(0, 0, 128, 128);
  noise(x, 128, 128, 34);
  t.concrete = tex(c);

  // roca / terrazas
  [c, x] = canvas(128, 128);
  x.fillStyle = '#7c7a6c'; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 400; i++) {
    x.fillStyle = `rgba(${40 + Math.random() * 60},${40 + Math.random() * 50},${30 + Math.random() * 40},0.35)`;
    x.fillRect(Math.random() * 128, Math.random() * 128, 3 + Math.random() * 8, 2 + Math.random() * 5);
  }
  noise(x, 128, 128, 20);
  t.rock = tex(c);

  // corteza
  [c, x] = canvas(64, 64);
  x.fillStyle = '#5a3f2a'; x.fillRect(0, 0, 64, 64);
  x.fillStyle = 'rgba(0,0,0,0.3)';
  for (let i = 0; i < 12; i++) x.fillRect(Math.random() * 64, 0, 2, 64);
  noise(x, 64, 64, 20);
  t.bark = tex(c);

  // fachadas
  t.facades = [
    facade('#d8c4a0', ['#8fb3cc', '#2b4a63'], '#efe9dc'),
    facade('#a6a7a4', ['#9cc0d8', '#25425c'], '#d9d9d6'),
    facade('#9c4f38', ['#8ab0c8', '#22384c'], '#e3ddd2'),
    facade('#e6e1d6', ['#a3c6dd', '#3a5f7c'], '#b9b2a4'),
    facade('#7d93a6', ['#b8d6ea', '#1b3147'], '#e8eef2'),
    facade('#c9a24f', ['#90b5cd', '#28455d'], '#f0e7d0'),
  ];

  // franjas del tornado (alfa)
  [c, x] = canvas(256, 128);
  x.clearRect(0, 0, 256, 128);
  for (let i = 0; i < 90; i++) {
    const a = 0.08 + Math.random() * 0.35;
    x.fillStyle = `rgba(255,255,255,${a})`;
    const px = Math.random() * 256, w = 3 + Math.random() * 18;
    x.fillRect(px, 0, w, 128);
    if (px + w > 256) x.fillRect(px - 256, 0, w, 128);
  }
  t.streaks = tex(c, true, false);

  // particula suave
  [c, x] = canvas(64, 64);
  let g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  t.soft = tex(c, false, false);

  // resplandor
  [c, x] = canvas(128, 128);
  g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.15, 'rgba(255,240,200,0.8)');
  g.addColorStop(0.5, 'rgba(255,170,80,0.18)');
  g.addColorStop(1, 'rgba(255,120,40,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  t.glow = tex(c, false);

  // crater
  [c, x] = canvas(128, 128);
  g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(15,10,8,0.95)');
  g.addColorStop(0.55, 'rgba(35,25,18,0.8)');
  g.addColorStop(0.8, 'rgba(60,45,30,0.35)');
  g.addColorStop(1, 'rgba(60,45,30,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  t.crater = tex(c, false);

  // anillo de onda expansiva
  [c, x] = canvas(128, 128);
  g = x.createRadialGradient(64, 64, 40, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.7, 'rgba(255,230,190,0.7)');
  g.addColorStop(1, 'rgba(255,230,190,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  t.ring = tex(c, false);

  // madera de construccion (estilo tablones con marco)
  t.woodWall = woodPanel('wall');
  t.woodFloor = woodPanel('floor');
  t.woodRamp = woodPanel('ramp');

  return t;
}

function woodPanel(type) {
  const [c, x] = canvas(256, 256);
  const tones = ['#a5733f', '#93653a', '#b47e47', '#9c6c3c', '#aa7843', '#8e6036'];
  const vertical = type !== 'wall';
  const n = type === 'ramp' ? 8 : 5;
  const w = 256 / n;
  for (let i = 0; i < n; i++) {
    x.fillStyle = tones[(i * 7) % tones.length];
    if (vertical) x.fillRect(i * w, 0, w, 256); else x.fillRect(0, i * w, 256, w);
    // vetas
    x.strokeStyle = 'rgba(70,40,15,0.28)';
    x.lineWidth = 1.2;
    for (let g = 0; g < 5; g++) {
      x.beginPath();
      const off = i * w + 4 + Math.random() * (w - 8);
      for (let s = 0; s <= 256; s += 16) {
        const wob = Math.sin(s * 0.05 + g * 2 + i) * 2.5;
        if (vertical) { if (s === 0) x.moveTo(off + wob, s); else x.lineTo(off + wob, s); }
        else { if (s === 0) x.moveTo(s, off + wob); else x.lineTo(s, off + wob); }
      }
      x.stroke();
    }
    // nudo
    if (Math.random() < 0.5) {
      x.fillStyle = 'rgba(80,45,18,0.45)';
      x.beginPath();
      const kx = vertical ? i * w + w / 2 : 40 + Math.random() * 176;
      const ky = vertical ? 40 + Math.random() * 176 : i * w + w / 2;
      x.ellipse(kx, ky, vertical ? 4 : 7, vertical ? 7 : 4, 0, 0, Math.PI * 2);
      x.fill();
    }
    // separacion entre tablones
    x.fillStyle = 'rgba(40,20,6,0.65)';
    if (vertical) x.fillRect(i * w, 0, 2, 256); else x.fillRect(0, i * w, 256, 2);
    x.fillStyle = 'rgba(255,225,180,0.12)';
    if (vertical) x.fillRect(i * w + 2, 0, 2, 256); else x.fillRect(0, i * w + 2, 256, 2);
  }
  noise(x, 256, 256, 14);
  if (type === 'ramp') {
    // escalones
    for (let i = 0; i < n; i++) {
      x.fillStyle = 'rgba(30,15,5,0.35)'; x.fillRect(i * w + w - 6, 0, 6, 256);
      x.fillStyle = 'rgba(255,230,190,0.2)'; x.fillRect(i * w + 2, 0, 3, 256);
    }
  }
  if (type === 'wall') {
    // viga diagonal
    x.save();
    x.lineCap = 'square';
    x.strokeStyle = '#5c3917'; x.lineWidth = 20;
    x.beginPath(); x.moveTo(22, 234); x.lineTo(234, 22); x.stroke();
    x.strokeStyle = 'rgba(255,215,160,0.25)'; x.lineWidth = 3;
    x.beginPath(); x.moveTo(16, 226); x.lineTo(226, 16); x.stroke();
    x.restore();
  }
  // marco
  x.strokeStyle = '#583616'; x.lineWidth = 18; x.strokeRect(9, 9, 238, 238);
  x.strokeStyle = 'rgba(255,215,160,0.28)'; x.lineWidth = 2; x.strokeRect(19, 19, 218, 218);
  x.strokeStyle = 'rgba(0,0,0,0.35)'; x.lineWidth = 2; x.strokeRect(1, 1, 254, 254);
  // clavos
  x.fillStyle = '#cfd3d6';
  for (const [nx, ny] of [[9, 9], [247, 9], [9, 247], [247, 247], [128, 9], [128, 247], [9, 128], [247, 128]]) {
    x.beginPath(); x.arc(nx, ny, 3, 0, Math.PI * 2); x.fill();
  }
  return tex(c, false);
}

// Caja con UV en metros: la textura se repite segun el tamano real
const geoCache = new Map();
export function boxGeo(w, h, d, tileU = 3, tileV = 3.2) {
  const key = `${w.toFixed(2)}_${h.toFixed(2)}_${d.toFixed(2)}_${tileU}_${tileV}`;
  let g = geoCache.get(key);
  if (g) return g;
  g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      uv.setXY(idx, uv.getX(idx) * dims[f][0] / tileU, uv.getY(idx) * dims[f][1] / tileV);
    }
  }
  geoCache.set(key, g);
  return g;
}
