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

  return t;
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
