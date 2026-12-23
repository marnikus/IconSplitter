// png.mjs — the pixels of a screenshot. Chrome's own pictures only: 8 bits, RGB or
// RGBA, not interlaced; and a piece of it as a new file, for the recognizer.
// Node's zlib does the packing; no package is needed.

import { crc32, deflateSync, inflateSync } from "node:zlib";

/** The size, the kind and the packed data of the file. */
function chunksOf(file) {
  const data = [];
  let head = null;
  for (let at = 8; at + 8 <= file.length;) {
    const size = file.readUInt32BE(at), type = file.toString("latin1", at + 4, at + 8), body = file.subarray(at + 8, at + 8 + size);
    if (type === "IHDR") head = { width: body.readUInt32BE(0), height: body.readUInt32BE(4), depth: body[8], color: body[9], interlaced: body[12] };
    if (type === "IDAT") data.push(body);
    at += size + 12;
  }
  if (head === null || head.depth !== 8 || head.interlaced !== 0 || ![2, 6].includes(head.color)) throw new Error("the screenshot is not a picture this program knows");
  return { ...head, bytes: head.color === 6 ? 4 : 3, packed: Buffer.concat(data) };
}

/** Paeth's predictor, as the PNG standard writes it. */
function nearest(a, b, c) {
  const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Undoes one row's filter in place; `up` = the finished row above, or zeros. "Up" is the one Chrome uses, see `rowsOf`. */
const UNFILTER = {
  1: (row, _up, n) => { for (let i = n; i < row.length; i += 1) row[i] += row[i - n]; },
  3: (row, up, n) => { for (let i = 0; i < row.length; i += 1) row[i] += ((i >= n ? row[i - n] : 0) + up[i]) >> 1; },
  4: (row, up, n) => { for (let i = 0; i < row.length; i += 1) row[i] += i >= n ? nearest(row[i - n], up[i], up[i - n]) : up[i]; },
};

/** Adds four bytes at a time, each on its own: a picture of a page has 60 million of them. */
function addWords(words, at, above, n) {
  for (let i = 0; i < n; i += 1) {
    const a = words[at + i], b = words[above + i];
    words[at + i] = ((a & 0x7f7f7f7f) + (b & 0x7f7f7f7f)) ^ ((a ^ b) & 0x80808080);
  }
}

/** The finished rows of the picture, each `wide` bytes long: `stride` of them, and up to three to spare. */
function rowsOf({ height, bytes, stride, packed }) {
  const raw = inflateSync(packed), wide = Math.ceil(stride / 4) * 4, none = Buffer.alloc(stride);
  const rows = Buffer.from(new ArrayBuffer(wide * height)), words = new Uint32Array(rows.buffer);
  for (let y = 0; y < height; y += 1) {
    const from = y * (stride + 1), kind = raw[from], at = y * wide, coded = raw.subarray(from + 1, from + 1 + stride);
    // Most rows of a page are the same as the one above.
    if (kind === 2 && y > 0 && coded.equals(none)) { rows.copy(rows, at, at - wide, at); continue; }
    coded.copy(rows, at);
    if (kind === 2 && y > 0) addWords(words, at / 4, (at - wide) / 4, wide / 4);
    else UNFILTER[kind]?.(rows.subarray(at, at + stride), y > 0 ? rows.subarray(at - wide, at) : none, bytes);
  }
  return { rows, wide };
}

const SIGN = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
function chunk(type, body) {
  const named = Buffer.concat([Buffer.from(type, "latin1"), body]), out = Buffer.alloc(named.length + 8);
  out.writeUInt32BE(body.length, 0);
  named.copy(out, 4);
  out.writeUInt32BE(crc32(named), named.length + 4);
  return out;
}

/** A picture as a file: `rows` = each row's filter (none) and its points. */
function fileOf({ width, height, color }, rows) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  head[9] = color;
  return Buffer.concat([SIGN, chunk("IHDR", head), chunk("IDAT", deflateSync(rows, { level: 1 })), chunk("IEND", Buffer.alloc(0))]);
}

/** `{ width, height, at(x, y) → [r, g, b], piece(box) → a PNG file }`; a point outside is white. */
export function decodePng(file) {
  const head = chunksOf(file), { width, height, bytes, color } = head;
  const { rows, wide } = rowsOf({ ...head, stride: width * bytes });
  const at = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return [255, 255, 255];
    const i = Math.floor(y) * wide + Math.floor(x) * bytes;
    return [rows[i], rows[i + 1], rows[i + 2]];
  };
  const piece = (box) => {
    const line = box.width * bytes + 1, out = Buffer.alloc(line * box.height, 255);
    for (let y = 0; y < box.height; y += 1) {
      out[y * line] = 0;
      const from = (box.y + y) * wide;
      if (box.y + y < height) rows.copy(out, y * line + 1, from + box.x * bytes, from + Math.min(width, box.x + box.width) * bytes);
    }
    return fileOf({ ...box, color }, out);
  };
  return { width, height, at, piece };
}
