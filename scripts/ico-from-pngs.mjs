/**
 * Build a Windows .ico from PNG files (PNG payload per image — Vista+).
 * Avoids png-to-ico / Pillow bugs that produced corrupt or huge ICO files.
 */
import fs from "node:fs";

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** @param {Buffer} png */
function pngDimensions(png) {
  if (png.length < 24 || !png.subarray(0, 8).equals(PNG_SIG)) {
    throw new Error("Not a PNG buffer");
  }
  return { w: png.readUInt32BE(16), h: png.readUInt32BE(20) };
}

/** @param {Buffer[]} pngBuffers */
export function pngBuffersToIco(pngBuffers) {
  const images = pngBuffers.map((buf) => ({ ...pngDimensions(buf), buf })).sort((a, b) => a.w - b.w);

  const count = images.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);

  const entries = Buffer.alloc(count * 16);
  const chunks = [header, entries];
  let offset = 6 + count * 16;

  images.forEach((img, i) => {
    const base = i * 16;
    entries[base] = img.w >= 256 ? 0 : img.w;
    entries[base + 1] = img.h >= 256 ? 0 : img.h;
    entries[base + 4] = 1;
    entries[base + 5] = 0;
    entries.writeUInt16LE(32, base + 6);
    entries.writeUInt32LE(img.buf.length, base + 8);
    entries.writeUInt32LE(offset, base + 12);
    chunks.push(img.buf);
    offset += img.buf.length;
  });

  return Buffer.concat(chunks);
}

/** @param {string[]} pngPaths */
export function pngPathsToIco(pngPaths) {
  const bufs = pngPaths.map((p) => fs.readFileSync(p));
  return pngBuffersToIco(bufs);
}