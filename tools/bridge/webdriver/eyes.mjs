// eyes.mjs — sees a page the way a person does: pictures of it, the text on them
// (ocr.mjs) and their colours (png.mjs). Nothing is read from the page's code. All places
// are in the page's own pixels, so a mouse click can go where a word was seen.

import { createReader } from "./ocr.mjs";
import { decodePng } from "./png.mjs";

/** Text of 11 pixels is too small for the recognizer: the picture is taken larger. */
const SHARP = 2;
/** Another size, for a picture on which something was missed. */
export const LESS_SHARP = 1.6;
/** On a high picture the recognizer loses words: the page is taken in tiles, which overlap by more than a line. */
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

/** What one tile shows, in the page's own pixels. */
export async function seenOn(png, tile, scale, reader) {
  const [lines, pixels] = await Promise.all([reader.read(png), Promise.resolve().then(() => decodePng(Buffer.from(png, "base64")))]);
  const placed = (box) => ({ ...box, x: box.x / scale + tile.left, y: box.y / scale + tile.top, w: box.w / scale, h: box.h / scale });
  const mine = ({ y, h }) => y + h / 2 >= tile.own[0] && y + h / 2 < tile.own[1];
  return {
    at: (x, y) => pixels.at((x - tile.left) * scale, (y - tile.top) * scale),
    lines: lines.map((line) => ({ ...placed(line), words: line.words.map(placed) })).filter(mine),
  };
}

/** One picture of all tiles: `{ width, height, lines, at(x, y) }`. */
function joined(size, shots) {
  const at = (x, y) => {
    const found = shots.find(({ tile }) => x >= tile.left && x < tile.left + tile.wide && y >= tile.own[0] && y < tile.own[1]);
    return found === undefined ? [255, 255, 255] : found.seen.at(x, y);
  };
  return { ...size, lines: shots.flatMap(({ seen }) => seen.lines), at };
}

/** Looks at one browser tab. A tile that looks as before is not recognized again. */
export function createEyes(connection, sessionId, reader = createReader(), high = HIGH) {
  let last = [];
  let picture = null;
  const shoot = async (view, { left, wide, top, tall }, scale) => (await connection.send("Page.captureScreenshot", {
    format: "png", optimizeForSpeed: true, captureBeyondViewport: false, clip: { x: view.pageX + left, y: view.pageY + top, width: wide, height: tall, scale },
  }, sessionId)).data;
  /** A minimized window has no picture (a covered one has): it is opened again. */
  const opened = async () => {
    const { windowId, bounds } = await connection.send("Browser.getWindowForTarget", {}, sessionId).catch(() => ({}));
    if (bounds?.windowState === "minimized") await connection.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "normal" } }, sessionId);
  };
  return {
    /** `cut` = a column to divide the page at (list | form): one changes without the other. */
    async look(cut = null, scale = SHARP) {
      await opened();
      const { cssVisualViewport: view } = await connection.send("Page.getLayoutMetrics", {}, sessionId);
      const size = { width: Math.round(view.clientWidth), height: Math.round(view.clientHeight) };
      const shots = [];
      for (const tile of tilesOf(size, cut, high)) {
        const data = await shoot(view, tile, scale), key = JSON.stringify([tile, scale]);
        const old = last.find((shot) => shot.key === key && shot.data === data);
        shots.push(old ?? { key, data, tile, seen: await seenOn(data, tile, scale, reader) });
      }
      if (picture === null || shots.length !== last.length || shots.some((shot) => !last.includes(shot))) picture = joined(size, shots);
      last = shots;
      return picture;
    },
    stop: () => reader.stop(),
  };
}
