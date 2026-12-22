import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([lenBuf, combined, crcBuf]);
}

function renderBrandPng(size, safeMarginRatio = 0.08) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = size / 2;
  const cy = size / 2;
  const scale = 1 - safeMarginRatio * 2;
  const radius = (size * 0.36) * scale;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);

      // Base obsidian -> deep violet radial gradient
      const bgFactor = Math.max(0, 1 - dist / (size * 0.72));
      let r = Math.round(9 + bgFactor * 22);
      let g = Math.round(9 + bgFactor * 10);
      let b = Math.round(15 + bgFactor * 38);

      // Outer violet ring
      if (Math.abs(dist - radius) <= size * 0.022) {
        r = 124;
        g = 92;
        b = 255;
      }

      // Stylized gold crown / diamond center mark inside safe zone
      const nx = (x - cx) / (size * 0.28 * scale);
      const ny = (y - cy) / (size * 0.28 * scale);
      const inCrownBase = Math.abs(nx) <= 0.78 && ny >= 0.14 && ny <= 0.42;
      const inCrownBody =
        Math.abs(nx) <= 0.82 &&
        ny >= -0.45 &&
        ny <= 0.05 &&
        (Math.abs(nx) < 0.22 + (ny + 0.45) * 0.7 ||
          Math.abs(nx - 0.56) < 0.26 + (ny + 0.32) * 0.45 ||
          Math.abs(nx + 0.56) < 0.26 + (ny + 0.32) * 0.45);

      if (inCrownBase || inCrownBody) {
        r = 245;
        g = 199;
        b = 94;
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

const pubDir = path.resolve(process.cwd(), 'public');
fs.mkdirSync(pubDir, { recursive: true });
fs.writeFileSync(path.join(pubDir, 'pwa-192x192.png'), renderBrandPng(192, 0.06));
fs.writeFileSync(path.join(pubDir, 'pwa-512x512.png'), renderBrandPng(512, 0.06));
fs.writeFileSync(path.join(pubDir, 'pwa-maskable-512x512.png'), renderBrandPng(512, 0.16));
fs.writeFileSync(path.join(pubDir, 'apple-touch-icon.png'), renderBrandPng(180, 0.08));
console.log('Generated PWA PNG icons in public/.');
