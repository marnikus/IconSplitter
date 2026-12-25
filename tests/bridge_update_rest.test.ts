// @vitest-environment node
// bridge_update_rest.test.ts — looking for an update costs a resting helper almost nothing (2026-12-25,
// tools/bridge/distfresh.mjs; docs/current/sor/bridge-helper.md). Measured: every 10 s it read all the app's files two
// times, 4 s of processor time a minute, and answered nobody for 0.4 s. User: "make sure no performance issue".
import { mkdirSync, mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { computeSrcFingerprint, isDistStale } from "../tools/bridge/distfresh.mjs";

let dir = "", src = "", file = "";
const LONG_AGO = new Date(2026, 0, 1);
beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), "rest-")); src = path.join(dir, "src"); file = path.join(src, "deep", "a.ts"); mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, "one"); writeFileSync(path.join(src, "b.ts"), "two"); utimesSync(file, LONG_AGO, LONG_AGO); utimesSync(path.join(src, "b.ts"), LONG_AGO, LONG_AGO); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("looking for an update", () => {
  it("does not read a file again that has the same size and time", () => {
    const first = computeSrcFingerprint([src]), { mtime } = statSync(file);
    writeFileSync(file, "ONE"); utimesSync(file, mtime, mtime); // only somebody who reads it again can see this
    expect(computeSrcFingerprint([src])).toBe(first);
  });

  it("sees every real change: new bytes, another name, a new file, a removed one — and an old state again", () => {
    const seen = [computeSrcFingerprint([src])];
    writeFileSync(file, "six"); seen.push(computeSrcFingerprint([src]));
    writeFileSync(path.join(src, "c.ts"), ""); seen.push(computeSrcFingerprint([src]));
    rmSync(path.join(src, "b.ts")); seen.push(computeSrcFingerprint([src]));
    expect(new Set(seen).size).toBe(4);
    rmSync(path.join(src, "c.ts")); writeFileSync(path.join(src, "b.ts"), "two"); writeFileSync(file, "one");
    expect(computeSrcFingerprint([src])).toBe(seen[0]);
  });

  it("two watched places do not answer for each other", () => {
    expect(computeSrcFingerprint([path.join(src, "deep")])).not.toBe(computeSrcFingerprint([src]));
    expect(computeSrcFingerprint([src])).toBe(computeSrcFingerprint([src]));
  });

  it("a page built from these files is fresh, one with another stamp is not", () => {
    const page = path.join(dir, "index.html"), stamp = (s: string) => writeFileSync(page, `<meta name="iconsplitter-src-hash" content="${s}">`);
    stamp(computeSrcFingerprint([src])); expect(isDistStale(page, [src])).toBe(false);
    stamp("0".repeat(64)); expect(isDistStale(page, [src])).toBe(true);
    writeFileSync(page, ""); expect(isDistStale(page, [src])).toBe(true);
    rmSync(page); expect(isDistStale(page, [src])).toBe(true);
  });
});
