// Genera build/icon.png (512x512) sin dependencias: fondo de advertencia + embudo de tornado.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const S = 512;
const px = new Uint8Array(S * S * 4);

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function set(x, y, r, g, b, a = 255) {
  const i = (y * S + x) * 4;
  const fa = a / 255, ia = 1 - fa;
  px[i] = r * fa + px[i] * ia;
  px[i + 1] = g * fa + px[i + 1] * ia;
  px[i + 2] = b * fa + px[i + 2] * ia;
  px[i + 3] = Math.max(px[i + 3], a);
}

const R = 96; // radio esquinas
for (let y = 0; y < S; y++) {
  for (let x = 0; x < S; x++) {
    const cx = Math.max(R, Math.min(S - R, x)), cy = Math.max(R, Math.min(S - R, y));
    const d = Math.hypot(x - cx, y - cy);
    if (d > R) continue;
    const edge = Math.min(1, R - d);
    // fondo: degradado oscuro con franjas de peligro en la base
    const t = y / S;
    let r = 18 + 30 * t, g = 20 + 22 * t, b = 26 + 18 * t;
    if (y > S * 0.84) {
      const stripe = Math.floor((x + y) / 34) % 2 === 0;
      [r, g, b] = stripe ? [255, 198, 26] : [17, 17, 17];
    }
    set(x, y, r, g, b, 255 * edge);
  }
}

// embudo del tornado: elipses apiladas que se estrechan hacia abajo
for (let k = 0; k < 15; k++) {
  const f = k / 14;
  const cy = 90 + f * 300;
  const cx = 256 + Math.sin(f * 3.2) * 28 * f;
  const rx = 150 * Math.pow(1 - f, 1.25) + 16;
  const ry = 16 + 8 * (1 - f);
  const shade = 235 - f * 40;
  for (let y = Math.floor(cy - ry - 3); y <= cy + ry + 3; y++) {
    for (let x = Math.floor(cx - rx - 3); x <= cx + rx + 3; x++) {
      if (x < 0 || y < 0 || x >= S || y >= S) continue;
      const e = Math.hypot((x - cx) / rx, (y - cy) / ry);
      if (e > 1.06) continue;
      const a = Math.max(0, Math.min(1, (1.06 - e) * 12));
      const ring = e > 0.78 ? 1 : 0.86;
      set(x, y, shade * ring, shade * ring, (shade + 10) * ring, 255 * a);
    }
  }
}

// PNG
const raw = Buffer.alloc(S * (S * 4 + 1));
for (let y = 0; y < S; y++) {
  raw[y * (S * 4 + 1)] = 0;
  Buffer.from(px.buffer, y * S * 4, S * 4).copy(raw, y * (S * 4 + 1) + 1);
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4);
ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);
mkdirSync('build', { recursive: true });
writeFileSync('build/icon.png', png);
console.log('build/icon.png generado');
