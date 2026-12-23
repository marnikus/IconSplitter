// ocr.mjs — the text on a picture, read by Windows itself (ocr.ps1): on this computer,
// without a network, a key or a cost. One reader process for a whole run. The picture is
// handed over in memory, never as a file.

import { spawn } from "node:child_process";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "ocr.ps1");
const START_MS = 20_000;
const READ_MS = 30_000;
/** Windows' own limit of a picture's side; the reader tells it at its start. */
const MAX_SIDE = 10_000;

export const canRead = (platform = process.platform) => platform === "win32";

/** One recognized line: its text, its box, and its words with theirs, in the pixels of the picture before it was enlarged. */
function lineOf(raw, scale) {
  const words = raw.map(({ t, b }) => { const [x, y, w, h] = b.map((n) => n / scale); return { text: t, x, y, w, h }; });
  const x = Math.min(...words.map((w) => w.x)), y = Math.min(...words.map((w) => w.y));
  return {
    text: words.map((w) => w.text).join(" "), words, x, y,
    w: Math.max(...words.map((w) => w.x + w.w)) - x, h: Math.max(...words.map((w) => w.y + w.h)) - y,
  };
}

/** Two strips of one picture overlap a little: the same line may have been read in both. */
const middle = (l) => [l.x + l.w / 2, l.y + l.h / 2];
const once = (lines) => lines.filter((line, i) => !lines.slice(0, i).some((other) => middle(other).every((v, k) => Math.abs(v - middle(line)[k]) < 5)));

/** `{ read(pngBase64, scale), stop() }`: reads the picture enlarged so much, and answers its lines in its own pixels. */
export function createReader(spawnFn = spawn) {
  const waiting = new Map();
  let child = null;
  let id = 0;
  const failAll = (reason) => {
    for (const entry of waiting.values()) entry.reject(new Error(reason));
    waiting.clear();
    child = null;
  };
  const expect = (key, ms) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => { waiting.delete(key); reject(new Error("Windows' text recognition did not answer")); }, ms);
    const settle = (fn) => (value) => { clearTimeout(timer); fn(value); };
    waiting.set(key, { resolve: settle(resolve), reject: settle(reject) });
  });
  const onLine = (text) => {
    let answer;
    try { answer = JSON.parse(text); } catch { failAll("Windows' text recognition gave an answer that cannot be read"); return; }
    const entry = waiting.get(answer.id);
    waiting.delete(answer.id);
    if (answer.error === "no-english") entry?.reject(new Error("Windows has no English text recognition — add the language “English (United States)” in Windows’ settings"));
    else if (answer.error !== undefined) entry?.reject(new Error(`Windows' text recognition failed: ${answer.error}`));
    else entry?.resolve(answer);
  };
  const begin = async () => {
    const own = spawnFn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", SCRIPT], { stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
    child = own;
    const gone = () => { if (child === own) failAll("Windows' text recognition ended"); };
    own.on("error", gone);
    own.on("exit", gone);
    own.stdin.on("error", () => undefined);
    createInterface({ input: own.stdout }).on("line", onLine);
    await expect(0, START_MS);
  };
  let starting = null;
  return {
    async read(png, scale = 1) {
      if (child === null) starting = begin();
      await starting;
      id += 1;
      const answer = expect(id, READ_MS);
      child?.stdin.write(`${id} ${scale} ${png}\n`);
      const { lines } = await answer;
      return once((lines ?? []).filter((l) => l.length > 0).map((l) => lineOf(l, scale)));
    },
    stop() { child?.stdin.end(); child = null; },
    maxSide: MAX_SIDE,
  };
}
