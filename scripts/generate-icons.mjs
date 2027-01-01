import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// Pure-Node RGBA PNG writer (zero external dependencies)
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  crcTable[i] = c >>> 0;
}
function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function writePng(filePath, w, h, renderPixel) {
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 4)] = 0;
    for (let x = 0; x < w; x++) {
      const [r, g, b, a] = renderPixel(x, y, w, h);
      const off = y * (1 + w * 4) + 1 + x * 4;
      raw[off] = Math.max(0, Math.min(255, Math.round(r)));
      raw[off + 1] = Math.max(0, Math.min(255, Math.round(g)));
      raw[off + 2] = Math.max(0, Math.min(255, Math.round(b)));
      raw[off + 3] = Math.max(0, Math.min(255, Math.round(a)));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(raw, { level: 6 });
  const png = Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, png);
}

function mix(a, b, t) {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function drawDropDashIcon(x, y, w, h, roundMask, transparentBg) {
  const nx = (x + 0.5) / w;
  const ny = (y + 0.5) / h;
  const cx = nx - 0.5;
  const cy = ny - 0.5;
  const dist = Math.hypot(cx, cy);

  if (roundMask && dist > 0.49) return [0, 0, 0, 0];

  // Background gradient (azure -> deep indigo)
  let r = mix(29, 15, ny);
  let g = mix(155, 23, ny);
  let b = mix(240, 62, ny);
  let a = transparentBg ? 0 : 255;

  // Sunset glow circle behind parcel
  const glow = Math.max(0, 1 - dist * 2.25);
  if (!transparentBg) {
    r = mix(r, 255, glow * 0.42);
    g = mix(g, 140, glow * 0.3);
    b = mix(b, 60, glow * 0.25);
  }

  // Soft drop shadow under parcel
  const sdx = (cx) / 0.28;
  const sdy = (cy - 0.24) / 0.08;
  if (!transparentBg && sdx * sdx + sdy * sdy < 1) {
    r *= 0.45; g *= 0.45; b *= 0.55;
  }

  // Express speed lines (left of box)
  const lines = [
    [0.14, 0.33, 0.32],
    [0.10, 0.44, 0.29],
    [0.16, 0.55, 0.32],
  ];
  for (const [lx1, ly, lx2] of lines) {
    if (nx >= lx1 && nx <= lx2 && Math.abs(ny - ly) < 0.022) {
      return [255, 224, 102, 255];
    }
  }

  // Tilted Coral Delivery Backpack / Box centered at (0.52, 0.5)
  const angle = -0.1;
  const bx = (nx - 0.53) * Math.cos(angle) - (ny - 0.51) * Math.sin(angle);
  const by = (nx - 0.53) * Math.sin(angle) + (ny - 0.51) * Math.cos(angle);
  if (Math.abs(bx) < 0.23 && Math.abs(by) < 0.24) {
    const edge = Math.abs(bx) > 0.205 || Math.abs(by) > 0.215;
    if (edge) return [255, 245, 230, 255];
    // Lid top
    if (by < -0.11) return [255, 130, 56, 255];
    // Coral express body
    let cr = 255;
    let cg = mix(106, 68, (by + 0.24) / 0.48);
    let cb = 34;
    // Glowing golden tape stripe
    if (Math.abs(by + 0.02) < 0.045) {
      return [255, 222, 92, 255];
    }
    // White forward arrow emblem
    const ax = bx + 0.01;
    const ay = by - 0.1;
    if (ax > -0.07 && ax < 0.08 && Math.abs(ay) < (0.08 - ax) * 0.6) {
      return [255, 255, 255, 255];
    }
    return [cr, cg, cb, 255];
  }

  // Outer glossy rim for standard launcher icon
  if (roundMask && dist > 0.455) {
    return [255, 255, 255, 220];
  }

  return [r, g, b, a];
}

const resRoot = path.resolve('android/app/src/main/res');
const densities = [
  ['mipmap-mdpi', 48, 108],
  ['mipmap-hdpi', 72, 162],
  ['mipmap-xhdpi', 96, 216],
  ['mipmap-xxhdpi', 144, 324],
  ['mipmap-xxxhdpi', 192, 432],
];

for (const [folder, size, fgSize] of densities) {
  const dir = path.join(resRoot, folder);
  writePng(path.join(dir, 'ic_launcher.png'), size, size, (x, y, w, h) =>
    drawDropDashIcon(x, y, w, h, false, false)
  );
  writePng(path.join(dir, 'ic_launcher_round.png'), size, size, (x, y, w, h) =>
    drawDropDashIcon(x, y, w, h, true, false)
  );
  writePng(path.join(dir, 'ic_launcher_foreground.png'), fgSize, fgSize, (x, y, w, h) =>
    drawDropDashIcon(x, y, w, h, false, true)
  );
}

console.log('Generated branded DropDash launcher icons for all Android densities.');
