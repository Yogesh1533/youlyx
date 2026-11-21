import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const iconsDir = resolve(__dirname, '../chrome-extension/icons');
mkdirSync(iconsDir, { recursive: true });

// CRC32 helper for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createIconPng(size) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  // Draw a sleek rounded gradient badge with an upward cyan/emerald trend pulse
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const center = (size - 1) / 2;
  const radius = size * 0.45;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter type 0
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      const dx = Math.abs(x - center);
      const dy = Math.abs(y - center);
      // Superellipse / squircle mask
      const dist = Math.pow(dx / radius, 3) + Math.pow(dy / radius, 3);
      if (dist <= 1.0) {
        // Deep indigo-blue to electric cyan gradient
        const t = (x + y) / (2 * size);
        let r = Math.round(15 + t * 20);
        let g = Math.round(35 + t * 185);
        let b = Math.round(130 + t * 125);

        // Draw "IQ" lightning/bar motif in white/emerald near center
        const nx = (x / size);
        const ny = (y / size);
        const isBar1 = nx >= 0.24 && nx <= 0.34 && ny >= 0.48 && ny <= 0.75;
        const isBar2 = nx >= 0.44 && nx <= 0.54 && ny >= 0.34 && ny <= 0.75;
        const isBar3 = nx >= 0.64 && nx <= 0.74 && ny >= 0.22 && ny <= 0.75;
        if (isBar1 || isBar2 || isBar3) {
          r = 255;
          g = 255;
          b = 255;
        }
        raw[px] = r;
        raw[px + 1] = g;
        raw[px + 2] = b;
        raw[px + 3] = 255;
      } else {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
      }
    }
  }

  const idat = deflateSync(raw);
  const iend = Buffer.alloc(0);

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', iend),
  ]);
}

for (const size of [16, 48, 128]) {
  const out = resolve(iconsDir, `icon-${size}.png`);
  writeFileSync(out, createIconPng(size));
  console.log(`Generated ${out} (${size}x${size})`);
}
