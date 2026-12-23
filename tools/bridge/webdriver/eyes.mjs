// eyes.mjs — sees a page the way a person does: a picture of it, the text on it (ocr.mjs)
// and its colours (png.mjs). Nothing is read from the page's code. All places are in the
// page's own pixels, so a mouse click can go where a word was seen.
// The picture is always the whole view as it is: for a part of it, or for a larger one, a
// visible window really moves and zooms the page (user, 2026-12-23: "flickering like if zoom
// in out"). It is cut and enlarged here.

import { createReader } from "./ocr.mjs";
import { decodePng } from "./png.mjs";

/**
 * Text of 11 pixels is too small for the recognizer: it gets the page this much larger. The first is what the browser draws
 * by itself (stage.mjs). At each size it now and then misses a word or half a name, but not the same one: measured.
 */
export const SIZES = Object.freeze([2, 1.6, 2.4]);
/** On a high picture the recognizer loses words: it gets the page in tiles, which overlap by more than a line. */
const HIGH = 1000;
const OVER = 24;

/** The tiles of a page: `own` = the heights whose lines belong to it. */
export function tilesOf({ width, height }, cut, high = HIGH) {
  const columns = cut !== null && cut > 0 && cut < width ? [[0, cut], [cut, width - cut]] : [[0, width]];
  const rows = Math.max(1, Math.ceil((height - OVER) / high)), step = Math.ceil(height / rows);
  return columns.flatMap(([left, wide]) => Array.from({ length: rows }, (_, i) => {
    const from = i * step, to = Math.min(height, from + step), top = Math.max(0, from - OVER);
    return { left, wide, own: [from, to], top, tall: Math.min(height, to + OVER) - top };
  }));
}

/** Looks at one browser tab. A tile that looks as before is not recognized again. */
export function createEyes(connection, sessionId, reader = createReader(), high = HIGH) {
  let last = { data: null, key: null, picture: null, tiles: [] };
  /** A minimized window has no picture (a covered one has): it is opened again. */
  const opened = async () => {
    const { windowId, bounds } = await connection.send("Browser.getWindowForTarget", {}, sessionId).catch(() => ({}));
    if (bounds?.windowState === "minimized") await connection.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "normal" } }, sessionId);
  };
  const sizeNow = async () => {
    const { cssVisualViewport: view } = await connection.send("Page.getLayoutMetrics", {}, sessionId);
    return { width: Math.round(view.clientWidth), height: Math.round(view.clientHeight) };
  };
  const linesOn = async (pixels, tile, ratio, scale) => {
    const [x, y, width, height] = [tile.left, tile.top, tile.wide, tile.tall].map((n) => Math.round(n * ratio));
    const png = pixels.piece({ x, y, width, height }).toString("base64"), key = JSON.stringify([tile, scale]);
    const old = last.tiles.find((t) => t.key === key && t.png === png);
    if (old !== undefined) return old;
    const placed = (box) => ({ ...box, x: box.x / ratio + tile.left, y: box.y / ratio + tile.top, w: box.w / ratio, h: box.h / ratio });
    const mine = ({ y: at, h }) => at + h / 2 >= tile.own[0] && at + h / 2 < tile.own[1];
    const lines = await reader.read(png, scale / ratio);
    return { key, png, lines: lines.map((line) => ({ ...placed(line), words: line.words.map(placed) })).filter(mine) };
  };
  return {
    /** `{ width, height, ratio, lines, at(x, y) }`: `ratio` = how many of its pixels make one of the page's; `cut` = a column to divide the page at (list | form): one changes without the other. */
    async look(cut = null, scale = SIZES[0]) {
      await opened();
      const size = await sizeNow(), key = JSON.stringify([size, cut, scale]);
      const { data } = await connection.send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true }, sessionId);
      if (data === last.data && key === last.key) return last.picture;
      const pixels = decodePng(Buffer.from(data, "base64")), tiles = [];
      // A scroll bar is on the picture but not in the page's size: it stands at one side only.
      const ratio = Math.min(pixels.width / size.width, pixels.height / size.height);
      for (const tile of tilesOf(size, cut, high)) tiles.push(await linesOn(pixels, tile, ratio, scale));
      last = { data, key, tiles, picture: { ...size, ratio, lines: tiles.flatMap(({ lines }) => lines), at: (x, y) => pixels.at(x * ratio, y * ratio) } };
      return last.picture;
    },
    stop: () => reader.stop(),
  };
}
