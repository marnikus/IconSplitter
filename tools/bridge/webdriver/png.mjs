// png.mjs — the pixels of a screenshot. Chrome's own pictures only: 8 bits, RGB or
// RGBA, not interlaced. Node's zlib does the unpacking; no package is needed.

import { inflateSync } from "node:zlib";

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

/** Undoes one row's filter in place; `up` = the finished row above, or zeros. */
const UNFILTER = {
  0: () => undefined,
  1: (row, _up, n) => { for (let i = n; i < row.length; i += 1) row[i] += row[i - n]; },
  2: (row, up) => { for (let i = 0; i < row.length; i += 1) row[i] += up[i]; },
  3: (row, up, n) => { for (let i = 0; i < row.length; i += 1) row[i] += ((i >= n ? row[i - n] : 0) + up[i]) >> 1; },
  4: (row, up, n) => { for (let i = 0; i < row.length; i += 1) row[i] += i >= n ? nearest(row[i - n], up[i], up[i - n]) : up[i]; },
};

/** `{ width, height, at(x, y) → [r, g, b] }`; a point outside is white. */
export function decodePng(file) {
  const { width, height, bytes, packed } = chunksOf(file);
  const raw = inflateSync(packed), stride = width * bytes;
  let up = Buffer.alloc(stride);
  for (let y = 0; y < height; y += 1) {
    const from = y * (stride + 1) + 1, row = raw.subarray(from, from + stride);
    UNFILTER[raw[from - 1]](row, up, bytes);
    up = row;
  }
  const at = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return [255, 255, 255];
    const i = Math.floor(y) * (stride + 1) + 1 + Math.floor(x) * bytes;
    return [raw[i], raw[i + 1], raw[i + 2]];
  };
  return { width, height, at };
}
