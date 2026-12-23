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
  it("knows pictures with transparency, and refuses another file", () => {
    expect(decodePng(pngOf([[9, 8, 7, 255, 6, 5, 4, 255]], [4], 4)).at(1, 0)).toEqual([6, 5, 4]);
    expect(() => decodePng(Buffer.from("no picture at all"))).toThrow(/not a picture/);
  });
});

/** Windows' recognizer as a process: `reply` answers a picture with a line of text, or null for silence. */
function fakeProcess(first: string, reply: (id: number, png: string) => string | null = () => null) {
  const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough() });
  child.stdin.on("data", (data: Buffer) => { const [id, png] = String(data).trim().split(" "), text = reply(Number(id), png); if (text !== null) child.stdout.write(`${text}\n`); });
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
      if (method === "Page.getLayoutMetrics") return { cssVisualViewport: { clientWidth: 1, clientHeight: 2, pageX: 0, pageY: 0 } };
      if (method === "Browser.getWindowForTarget") return { windowId: 7, bounds: { windowState: state } };
      return method === "Page.captureScreenshot" ? { data: picture(shades()) } : {};
    };
    return { calls, send };
  };
  const line: SeenLine = { text: "Save", x: 1, y: 2, w: 1, h: 1, words: [{ text: "Save", x: 1, y: 2, w: 1, h: 1 }] };

  it("answers places and colours in the page's own pixels, and reads the same picture once", async () => {
    let shade = 50;
    const read = vi.fn(async () => [line]);
    const eyes = createEyes(browser(() => shade), "s", { read, stop: vi.fn(), maxSide: 10_000 });
    const first = await eyes.look();
    expect(first.lines).toMatchObject([{ text: "Save", x: 0.5, y: 1, w: 0.5, h: 0.5 }]);
    expect([first.at(0, 0), first.at(0.5, 1)]).toEqual([[50, 50, 50], [0, 0, 0]]);
    expect(await eyes.look()).toBe(first);
    expect(read).toHaveBeenCalledTimes(1);
    shade = 60;
    expect((await eyes.look()).at(0, 0)).toEqual([60, 60, 60]);
    expect(read).toHaveBeenCalledTimes(2);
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

it("makes the page as high as it is, follows it when it grows, and gives it back to the person", async () => {
  let high = 900;
  const sizes: any[] = [];
  const stage = createStage({ send: async (method, params) => {
    if (method === "Page.getLayoutMetrics") return { cssContentSize: { height: high }, cssVisualViewport: { clientWidth: 1300 } };
    sizes.push(method.endsWith("clearDeviceMetricsOverride") ? "window" : [params!.width, params!.height]);
    return {};
  } }, "s");
  expect([await stage.fit(), await stage.fit()]).toEqual([true, false]);
  high = 5000;
  expect(await stage.fit()).toBe(true);
  high = 90_000;
  expect([await stage.fit(), await stage.fit()]).toEqual([true, false]);
  expect([await stage.normal(), await stage.normal()]).toEqual([true, false]);
  expect(sizes).toEqual([[2500, 2000], [2500, 5040], [2500, 6400], "window"]);
});
