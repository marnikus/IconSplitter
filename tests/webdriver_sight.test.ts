// @vitest-environment node
// Eyes, hands and stage of a robot that looks at a page: pixels, tiles, Windows' text
// recognition (its process stood in for), mouse and keyboard, the size of the page.

import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { crc32, deflateSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { createEyes, tilesOf } from "../tools/bridge/webdriver/eyes.mjs";
import { createHands } from "../tools/bridge/webdriver/hands.mjs";
import { canRead, createReader, type SeenLine } from "../tools/bridge/webdriver/ocr.mjs";
import { decodePng } from "../tools/bridge/webdriver/png.mjs";
import { createStage } from "../tools/bridge/webdriver/stage.mjs";

/** A PNG of `rows`, each with its own filter, as Chrome writes them. */
function pngOf(rows: number[][], filters: number[], bytes = 3): Buffer {
  const chunk = (type: string, body: Buffer) => {
    const named = Buffer.concat([Buffer.from(type, "latin1"), body]), out = Buffer.alloc(8 + body.length + 4);
    out.writeUInt32BE(body.length, 0); named.copy(out, 4); out.writeUInt32BE(crc32(named), 8 + body.length);
    return out;
  };
  const paeth = (a: number, b: number, c: number) => { const p = a + b - c, d = [a, b, c].map((v) => Math.abs(v - p)); return d[0] <= d[1] && d[0] <= d[2] ? a : d[1] <= d[2] ? b : c; };
  const packed = rows.map((row, y) => {
    const up = rows[y - 1] ?? row.map(() => 0);
    const line = row.map((v, i) => { const a = row[i - bytes] ?? 0, b = up[i], c = i >= bytes ? up[i - bytes] : 0; return v - [0, a, b, (a + b) >> 1, paeth(a, b, c)][filters[y]]; });
    return Buffer.from([filters[y], ...line.map((v) => v & 255)]);
  });
  const head = Buffer.alloc(13);
  head.writeUInt32BE(rows[0].length / bytes, 0); head.writeUInt32BE(rows.length, 4); head.set([8, bytes === 4 ? 6 : 2], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(Buffer.concat(packed))), chunk("IEND", Buffer.alloc(0))]);
}

describe("decodePng", () => {
  const rows = [[10, 20, 30, 40, 50, 60], [200, 1, 90, 7, 255, 0], [5, 5, 5, 250, 251, 252], [90, 80, 70, 60, 50, 40], [1, 2, 3, 4, 5, 6]];
  it("reads the colours through every filter of the format, and white outside", () => {
    const seen = decodePng(pngOf(rows, [1, 2, 3, 4, 0]));
    expect([seen.width, seen.height]).toEqual([2, 5]);
    expect(rows.map((_, y) => [...seen.at(0, y), ...seen.at(1, y)])).toEqual(rows);
    expect(seen.at(-1, 0)).toEqual([255, 255, 255]);
    expect(seen.at(0, 5)).toEqual([255, 255, 255]);
  });
  it("cuts a piece out for the recognizer, white where the picture ends", () => {
    const file = decodePng(pngOf(rows, [1, 2, 3, 4, 0])).piece({ x: 1, y: 3, width: 2, height: 3 }), seen = decodePng(file);
    expect([seen.width, seen.height]).toEqual([2, 3]);
    expect([0, 1, 2].map((y) => [...seen.at(0, y), ...seen.at(1, y)])).toEqual([[60, 50, 40, 255, 255, 255], [4, 5, 6, 255, 255, 255], Array(6).fill(255)]);
    const at = file.indexOf("IDAT"), size = file.readUInt32BE(at - 4);
    expect(file.readUInt32BE(at + 4 + size)).toBe(crc32(file.subarray(at, at + 4 + size)));
  });
  it("adds every byte on its own, whatever its neighbours are, and repeats a row that is the same", () => {
    const wild = Array.from({ length: 6 }, (_, y) => Array.from({ length: 15 }, (_v, x) => (y === 4 ? 0 : (x * 83 + y * 131 + x * y * 29) % 256))), all = [...wild, wild[5], wild[5]];
    const seen = decodePng(pngOf(all, Array(8).fill(2)));
    expect(all.map((_, y) => [0, 1, 2, 3, 4].flatMap((x) => seen.at(x, y)))).toEqual(all);
  });
  it("knows pictures with transparency, and refuses another file", () => {
    expect(decodePng(pngOf([[9, 8, 7, 255, 6, 5, 4, 255]], [4], 4)).at(1, 0)).toEqual([6, 5, 4]);
    expect(() => decodePng(Buffer.from("no picture at all"))).toThrow(/not a picture/);
  });
});

/** Windows' recognizer as a process: `reply` answers a picture with a line of text, or null for silence. */
function fakeProcess(first: string, reply: (id: number, png: string, scale: number) => string | null = () => null) {
  const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough() });
  child.stdin.on("data", (data: Buffer) => { const [id, scale, png] = String(data).trim().split(" "), text = reply(Number(id), png, Number(scale)); if (text !== null) child.stdout.write(`${text}\n`); });
  child.stdin.on("finish", () => { child.emit("exit", 0); });
  setTimeout(() => { child.stdout.write(`${first}\n`); }, 1);
  return child;
}
const word = (t: string, ...b: number[]) => ({ t, b });

describe("the text recognition", () => {
  it("starts one process for a whole run and answers lines with their places, each once", async () => {
    const lines = [[word("Not", 10, 20, 30, 12), word("submitted", 45, 18, 80, 14)], [word("Not", 11, 21, 30, 12), word("submitted", 45, 19, 80, 14)], []];
    const spawn = vi.fn(() => fakeProcess('{"id":0,"max":10000}', (id) => JSON.stringify({ id, lines })));
    const reader = createReader(spawn);
    expect(await reader.read("AAA")).toEqual([{
      text: "Not submitted", x: 10, y: 18, w: 115, h: 14, words: [{ text: "Not", x: 10, y: 20, w: 30, h: 12 }, { text: "submitted", x: 45, y: 18, w: 80, h: 14 }],
    }]);
    await reader.read("BBB");
    expect(spawn).toHaveBeenCalledTimes(1);
    reader.stop();
  });

  it.each([
    ["Windows has no English recognition", '{"id":0,"error":"no-english"}', () => null, /add the language/],
    ["a picture cannot be read", '{"id":0}', (id: number) => JSON.stringify({ id, error: "bad picture" }), /failed: bad picture/],
    ["the answer is damaged", '{"id":0}', () => '{"id":1,"lines":[', /cannot be read/],
  ])("says so at once when %s", async (_what, first, reply, reason) => {
    await expect(createReader(() => fakeProcess(first, reply)).read("AAA")).rejects.toThrow(reason);
  });

  it("says so when the process ends in the middle of a picture", async () => {
    const child = fakeProcess('{"id":0}');
    const reading = createReader(() => child).read("AAA");
    setTimeout(() => { child.emit("exit", 1); }, 20);
    await expect(reading).rejects.toThrow(/ended/);
  });

  it("reads a picture enlarged, and answers in the picture's own pixels", async () => {
    const asked: number[] = [];
    const reader = createReader(() => fakeProcess('{"id":0}', (id, _png, scale) => { asked.push(scale); return JSON.stringify({ id, lines: [[word("Save", 100, 40, 60, 24)]] }); }));
    expect(await reader.read("AAA", 2)).toMatchObject([{ text: "Save", x: 50, y: 20, w: 30, h: 12, words: [{ x: 50, w: 30 }] }]);
    expect(asked).toEqual([2]);
    reader.stop();
  });

  it("exists on Windows only", () => { expect([canRead("win32"), canRead("linux")]).toEqual([true, false]); });
});

describe("the eyes", () => {
  it("takes a page in tiles that cover it once and overlap by more than a line", () => {
    const tiles = tilesOf({ width: 2500, height: 2400 }, 1700);
    expect(tiles.map((t) => [t.left, t.wide, ...t.own])).toEqual([[0, 1700, 0, 800], [0, 1700, 800, 1600], [0, 1700, 1600, 2400], [1700, 800, 0, 800], [1700, 800, 800, 1600], [1700, 800, 1600, 2400]]);
    expect(tiles.map((t) => [t.top, t.tall]).slice(0, 3)).toEqual([[0, 824], [776, 848], [1576, 824]]);
    expect(tilesOf({ width: 1300, height: 700 }, null)).toHaveLength(1);
  });

  const picture = (shade: number) => pngOf(Array.from({ length: 4 }, () => [shade, shade, shade, 0, 0, 0]), [0, 1, 2, 4]).toString("base64");
  const browser = (shades: () => number, state = "normal") => {
    const calls: Array<[string, any]> = [];
    const send = async (method: string, params: any = {}) => {
      calls.push([method, params]);
      if (method === "Page.getLayoutMetrics") return { cssVisualViewport: { clientWidth: 0.9, clientHeight: 2 } }; // a scroll bar takes some of the width
      if (method === "Browser.getWindowForTarget") return { windowId: 7, bounds: { windowState: state } };
      return method === "Page.captureScreenshot" ? { data: picture(shades()) } : {};
    };
    return { calls, send };
  };
  const line: SeenLine = { text: "Save", x: 1, y: 2, w: 1, h: 1, words: [{ text: "Save", x: 1, y: 2, w: 1, h: 1 }] };

  it("answers places and colours in the page's own pixels, and reads the same picture once", async () => {
    let shade = 50;
    const read = vi.fn(async () => [line]);
    const { calls, send } = browser(() => shade);
    const eyes = createEyes({ send }, "s", { read, stop: vi.fn(), maxSide: 10_000 });
    const first = await eyes.look();
    expect(first.ratio).toBe(2);
    expect(first.lines).toMatchObject([{ text: "Save", x: 0.5, y: 1, w: 0.5, h: 0.5 }]);
    expect([first.at(0, 0), first.at(0.5, 1)]).toEqual([[50, 50, 50], [0, 0, 0]]);
    expect(await eyes.look()).toBe(first);
    expect(read).toHaveBeenCalledTimes(1);
    shade = 60;
    expect((await eyes.look()).at(0, 0)).toEqual([60, 60, 60]);
    expect(read).toHaveBeenCalledTimes(2);
    // User, 2026-12-23: "flickering like if zoom in out". A visible window really zooms for a picture of a part, or of another size.
    const taken = calls.filter(([method]) => method === "Page.captureScreenshot").map(([, params]) => params);
    expect(taken).toHaveLength(3);
    expect(taken.every((params) => params.clip === undefined && params.captureBeyondViewport !== true)).toBe(true);
  });

  it("opens a minimized window again, for it has no picture, and leaves any other alone", async () => {
    for (const [state, count] of [["minimized", 1], ["maximized", 0]] as const) {
      const { calls, send } = browser(() => 1, state);
      await createEyes({ send }, "s", { read: async () => [], stop: vi.fn(), maxSide: 10_000 }).look();
      expect(calls.filter(([method]) => method === "Browser.setWindowBounds")).toHaveLength(count);
    }
  });
});

describe("the hands", () => {
  it("clicks where it is told, with Ctrl when asked, and types over what is there", async () => {
    const calls: any[] = [];
    const hands = createHands({ send: async (method, params) => { calls.push([method.replace("Input.dispatch", ""), params]); } }, "s");
    await hands.click({ x: 10, y: 20 }, { ctrl: true });
    expect(calls.map(([, p]) => [p.type, p.x, p.y, p.modifiers])).toEqual([["mouseMoved", 10, 20, 2], ["mousePressed", 10, 20, 2], ["mouseReleased", 10, 20, 2]]);
    calls.length = 0;
    await hands.write("five words");
    await hands.press("Enter");
    expect(calls.map(([m, p]) => p.key ? `${p.type} ${p.key}${p.modifiers ? "+ctrl" : ""}` : `${m} ${p.text}`)).toEqual([
      "rawKeyDown a+ctrl", "keyUp a+ctrl", "rawKeyDown Backspace", "keyUp Backspace", "Input.insertText five words", "keyDown Enter", "keyUp Enter",
    ]);
  });
});

describe("the mouse wheel", () => {
  it("scrolls to the top of the page, over the list and not over the form", async () => {
    const send = vi.fn(async () => ({}));
    await createHands({ send }, "s").up();
    expect(send.mock.calls).toEqual([["Input.dispatchMouseEvent", { type: "mouseWheel", x: 400, y: 500, deltaX: 0, deltaY: -20_000 }, "s"]]);
  });
});

describe("the size of the page", () => {
  /** `view` = the window as it is, `screen` = as large as it can be, `page(height)` = how high the page then is. */
  const browser = (view: number[], screen = view, page = (high: number) => high + 255) => { // Shutterstock's: a footer hangs below a list as high as the window
    let size = view;
    const done: any[] = [];
    const stage = createStage({ send: async (method, params) => {
      if (method === "Page.getLayoutMetrics") return { cssContentSize: { height: page(size[1]) }, cssVisualViewport: { clientWidth: size[0], clientHeight: size[1] } };
      if (method === "Browser.getWindowForTarget") return { windowId: 7, bounds: { windowState: "normal" } };
      if (method === "Browser.setWindowBounds") { size = screen; done.push((params!.bounds as any).windowState); return {}; }
      if (method.endsWith("clearDeviceMetricsOverride")) { size = screen; done.push("window"); return {}; }
      size = [params!.width as number, params!.height as number];
      done.push([...size, params!.deviceScaleFactor, params!.scale]);
      return {};
    } }, "s");
    return { stage, done };
  };

  it("is left alone in a window the page fits in: it stays the normal page the person knows", async () => {
    // User, 2026-12-24: "it zoom in a lot and no other controls here? why it not a full working web".
    const { stage, done } = browser([2545, 1271]);
    expect([await stage.fit(), await stage.fit(), await stage.normal()]).toEqual([false, false, false]);
    expect(done).toEqual([]);
  });

  it("makes a small window as large as the screen, once", async () => {
    const { stage, done } = browser([1200, 800], [2545, 1271]);
    expect([await stage.fit(), await stage.fit(), await stage.fit()]).toEqual([true, false, false]);
    expect(done).toEqual(["maximized"]);
  });

  it("gives the page the room it needs where the screen is too small, never enlarged", async () => {
    const { stage, done } = browser([1200, 800], [1350, 1200]);
    expect([await stage.fit(), await stage.fit(), await stage.fit()]).toEqual([true, true, false]);
    expect(done).toEqual(["maximized", [1800, 1200, 0, undefined]]);
  });

  it("grows only when asked, to the page's own height and to a limit, and is given back to the person", async () => {
    let high = 900;
    const { stage, done } = browser([2545, 1271], undefined, () => high);
    await stage.fit();
    expect(await stage.grow()).toBe(true); // a form may be longer than its own part of the page
    expect(await stage.grow()).toBe(false);
    high = 5000;
    expect([await stage.fit(), await stage.grow(), await stage.grow()]).toEqual([false, true, false]);
    high = 90_000;
    expect([await stage.grow(), await stage.grow()]).toEqual([true, false]);
    expect([await stage.normal(), await stage.normal()]).toEqual([true, false]);
    expect(done).toEqual([[2545, 2000, 0, undefined], [2545, 5040, 0, undefined], [2545, 6400, 0, undefined], "window"]);
  });
});
