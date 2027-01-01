// @vitest-environment node
// bridge_library_saved_packages.test.ts — which finished files the library database has, briefly (2026-12-25,
// docs/current/sor/library-save-to-db.md; user: "if file in DB should be also visible in SVG to Upload and SVG builder
// on artboards rows"). A record is ~30 KB with its prompt and answer: the rows' note needs a few words of it, once.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_FORMAT_OPTIONS } from "../src/lib/exportformats";
import { sheetMarkOf } from "../src/lib/svgBuilder/sheetstate";
// @ts-expect-error — a plain .mjs module of the helper
import { openLibrary } from "../tools/bridge/library/db.mjs";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';
const made: string[] = [];
const open: Array<{ close: () => void }> = [];
afterEach(() => {
  for (const lib of open.splice(0)) lib.close();
  for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
});
async function lib() {
  const d = mkdtempSync(path.join(tmpdir(), "saved-packages-"));
  made.push(d);
  const got = await openLibrary(path.join(d, "library.sqlite"));
  if (!got.ok) throw new Error(got.reason);
  open.push(got.lib);
  return got.lib;
}
const META = { state: "accepted", title: "Red apple", description: "d", tags: ["a"], fingerprint: "m1", prompt: "SECRET PROMPT", response: "SECRET ANSWER" };
const pkg = (id: string, over: Record<string, unknown> = {}, record: Record<string, unknown> = {}) => ({
  id, kind: "icon", exportDir: `day/${id}/export`, stem: `${id}_stock`, svg: SVG, epsBase64: "JSFQUw==", sheet: null,
  record: { v: 1, pair: { id }, uploadName: `${id}_name`, source: { svgPath: `day/${id}.svg`, version: 2, fingerprint: "sha256:1", approval: "approved" },
    settings: { fingerprint: "s1", effective: { big: "x".repeat(5000) } }, metadata: META, ...record }, ...over,
});

describe("the finished files the database has, briefly", () => {
  it("says for each what it was made from — no prompt, no answer, no settings, no file content", async () => {
    const l = await lib();
    l.putPackages({ items: [pkg("apple"), pkg("sheet", { kind: "sheet", epsBase64: null }, { metadata: null, sheetState: "12:ab" })] });
    const got = l.savedPackages();
    expect(Object.keys(got).sort()).toEqual(["apple", "sheet"]);
    expect(got.apple).toMatchObject({
      name: "apple_name", eps: true, source: { svgPath: "day/apple.svg", version: 2, fingerprint: "sha256:1" }, settings: "s1",
      metadata: { state: "accepted", fingerprint: "m1" }, sheetState: null,
    });
    expect(Date.parse(got.apple.at)).toBeGreaterThan(0);
    expect(got.sheet).toMatchObject({ eps: false, metadata: null, sheetState: "12:ab" });
    expect(JSON.stringify(got)).not.toMatch(/SECRET|xxxxx|<svg/);
  });

  it("says of a sheet what it looked like when its files were made, as the app would say it of the sheet now, by the icons' ids of today (2027-01-01)", async () => {
    const l = await lib(), made = { ...DEFAULT_FORMAT_OPTIONS, rescaleArtboard: true, rescaleMegapixels: 20 }, settings = { fingerprint: "s", effective: { ...made, strokePx: 50 } }, config = { grid: { columns: 2, rows: 1 }, banner: { title: "FOOD", heroIconId: "apple" } };
    const sheet = { format: "x", config, icons: [{ name: "Apple", id: "apple" }, null, { id: "bread" }], metadata: { title: "Food", description: "d", tags: ["a"] }, seed: 7 };
    l.putPackages({ items: [pkg("s", { kind: "sheet", sheet }, { settings }), pkg("apple")] });
    const mark = sheetMarkOf({ ...sheet, seed: 8, icons: [{ id: "apple" }, null, { name: "other words", id: "bread" }] }, made);
    expect([l.savedPackages().s.sheetMark, l.savedPackages(["s"]).s.sheetMark, l.savedPackages().apple.sheetMark]).toEqual([mark, mark, undefined]);
    const other = { ...sheet, config: { ...config, banner: { ...config.banner, title: "FRUIT" } } };
    expect([sheetMarkOf(other, made), sheetMarkOf(sheet, { ...made, rescaleMegapixels: 30 }), sheetMarkOf(sheet, { ...made, jpegQuality: 0.1 }) === mark]).toEqual([expect.not.stringContaining(mark), expect.not.stringContaining(mark), true]);
    l.putPackages({ items: [pkg("s", { kind: "sheet", sheet: other }, { settings })] });
    expect(l.savedPackages().s.sheetMark).toBe(sheetMarkOf(other, made));
    l.putIcons([{ id: "apple_2", name: "apple", svg: SVG }]);
    l.putAliases({ apple: "apple_2" });
    expect(l.savedPackages().s.sheetMark).toBe(sheetMarkOf({ ...other, icons: [{ id: "apple_2" }, null, { id: "bread" }], config: { ...other.config, banner: { ...other.config.banner, heroIconId: "apple_2" } } }, made));
  });

  it("answers for some ids only; an id it does not have is simply not there", async () => {
    const l = await lib();
    l.putPackages({ items: [pkg("apple"), pkg("bread")] });
    expect(Object.keys(l.savedPackages(["bread", "nope"]))).toEqual(["bread"]);
    expect(l.savedPackages([])).toEqual({});
  });

  it("a package saved again, reverted or removed is answered as it is now — also within the same moment", async () => {
    const l = await lib();
    const settings = (fingerprint: string) => l.putPackages({ items: [pkg("apple", {}, { settings: { fingerprint } })] });
    for (const fp of ["s1", "s2", "s3"]) { settings(fp); expect(l.savedPackages().apple.settings).toBe(fp); }
    l.revertChange(l.listChanges()[0].seq);
    expect(l.savedPackages().apple.settings).toBe("s2");
    l.putPackages({ items: [], remove: ["apple"] });
    expect(l.savedPackages()).toEqual({});
  });

  it("a record without those fields (an older package) is still listed", async () => {
    const l = await lib();
    l.putPackages({ items: [{ ...pkg("old"), record: { v: 1 } }] });
    expect(l.savedPackages().old).toMatchObject({ name: null, source: { svgPath: null, version: null, fingerprint: null }, settings: null, metadata: null, sheetState: null });
  });

  it("gives the texts of the packages asked for: with \"Save to DB\" the database may be the only place that has them", async () => {
    const l = await lib();
    l.putPackages({ items: [pkg("apple"), pkg("bread", {}, { metadata: null })] });
    expect(l.packageTexts(["apple", "bread", "nope"])).toEqual({ apple: META });
  });
});
