// Generates the app icons (no brand artwork): a dark rounded square with a mouse outline.
// Usage: node tools/make-icons.mjs  → resources/tray.png (32 px), resources/tray@2x.png, build/icon.png (256 px)
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4);
  c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};

function icon(size) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const r = size / 2;
  const corner = size * 0.22;
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      // rounded square mask
      const dx = Math.max(corner - px, px - (size - corner), 0);
      const dy = Math.max(corner - py, py - (size - corner), 0);
      const inside = Math.hypot(dx, dy) <= corner;
      // mouse body: a capsule (half-width a, half-height b, end radius a), outlined; wheel: short bar
      const a = size * 0.24;
      const b = size * 0.34;
      const t = size * 0.07;
      const capsule = (ha, hb) => {
        const qy = Math.max(Math.abs(py - r) - (hb - ha), 0);
        return Math.hypot(px - r, qy) <= ha;
      };
      const ring = capsule(a, b) && !capsule(a - t, b - t);
      const dot = Math.abs(px - r) <= t / 2 && py >= r - b + t * 1.8 && py <= r - b + t * 4;
      const o = y * (size * 4 + 1) + 1 + x * 4;
      const [R, G, B, A] = !inside ? [0, 0, 0, 0] : ring || dot ? [226, 35, 52, 255] : [28, 28, 32, 255];
      raw[o] = R;
      raw[o + 1] = G;
      raw[o + 2] = B;
      raw[o + 3] = A;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

writeFileSync('resources/tray.png', icon(16));
writeFileSync('resources/tray@2x.png', icon(32));
writeFileSync('build/icon.png', icon(256));
console.log('icons written');
