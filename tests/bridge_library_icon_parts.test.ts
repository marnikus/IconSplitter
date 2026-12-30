// @vitest-environment node
// bridge_library_icon_parts.test.ts — the versions and AI pictures of an icon inside the library database (schema 13, 2026-12-30,
// docs/current/sor/library-db-icon-parts.md; user: "after import I expected to see exactly the same previews with selecting
// variants, the same functionality but inside the DB"): the import finds every file the record names, a version or picture is
// taken out, chosen or pasted over, and each of it can be put back.
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { openLibrary } from "../tools/bridge/library/db.mjs";

type Lib = Record<string, (...a: unknown[]) => unknown>;
interface Pair { pair: Record<string, unknown>; earlier: number[]; pictures?: string[] }
const made: string[] = [], open: Array<{ close: () => void }> = [];
afterEach(() => { for (const l of open.splice(0)) l.close(); for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

const svg = (n: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M${n} ${n}h9v9z"/></svg>`;
const PNG = (n: number) => Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, n]);
const DAY = "2026-11/2026-11-09/sun";
const temp = (): string => { const d = mkdtempSync(path.join(tmpdir(), "icon-parts-")); made.push(d); return d; };

/** The files of icon `name`: three drawings, the AI source, the original, one regenerated picture. Answers the AI source's "size:time". */
function files(at: string, name = "sun"): string {
  mkdirSync(at, { recursive: true });
  for (const n of [1, 2, 3]) writeFileSync(path.join(at, `${name}_v${n}.svg`), svg(n));
  [`${name}.png`, `${name}_v2.png`, "sheet.png"].forEach((f, i) => writeFileSync(path.join(at, f), PNG(i + 1)));
  const s = statSync(path.join(at, `${name}.png`));
  return `${s.size}:${Math.floor(s.mtimeMs)}`;
}
/** `front`: what its record has in front of the dated folder. */
const icon = (id: string, folder: string, { front = "", fingerprint = "9:1", name = "sun" } = {}) => ({
  id, name: id, label: `Icon ${id}`, style: "base", category: "", svg: svg(3), fingerprint: "3:3", version: 3, title: "Sun", description: "", tags: [], exportRecord: null, index: null, usage: [],
  sourceRoot: "a", folder, sourcePath: `${DAY}/${name}_v3.svg`, approvedAt: "2026-12-01T00:00:00.000Z",
  asset: { id, label: "Sun", version: 3, fingerprint: "3:3", svgPath: `${DAY}/${name}_v3.svg`, svgName: `${name}_v3.svg`, tags: [] },
  pair: {
    v: 2, pair: { id, base: name, suffix: "", dir: DAY }, review: "approved", preferred: 3, imagePreferred: 2,
    ai: { relPath: `${front}${DAY}/${name}.png`, name: `${name}.png`, fingerprint }, source: { relPath: `${front}${DAY}/sheet.png`, name: "sheet.png", fingerprint: "9:2" },
    imageVersions: [{ version: 2, file: `${front}${DAY}/${name}_v2.png`, status: "done" }],
    versions: [1, 2, 3].map((version) => ({ version, status: "generated", review: "approved", svgPath: `${front}${DAY}/${name}_v${version}.svg` })),
  },
});

async function lib(...icons: Array<Record<string, unknown>>): Promise<Lib> {
  const got = await openLibrary(path.join(temp(), "library.sqlite"));
  if (!got.ok) throw new Error(got.reason);
  open.push(got.lib);
  if (icons.length > 0) { (got.lib as Lib).putIcons(icons); await got.lib.settled(); }
  return got.lib as Lib;
}
const pairs = (l: Lib) => l.iconPairs(null) as Record<string, Pair>;
const drawingOf = (l: Lib, id: string) => (l.iconSvgs([id]) as Record<string, string>)[id];
const shownNow = (l: Lib, id: string) => (l.listIcons([id]) as Array<{ version: number }>)[0].version;
const picture = (l: Lib, id: string, at: string) => (l.iconPicture(id, at) as { bytes: Buffer } | null)?.bytes;
const seqOf = (out: unknown) => (out as { seq: number }).seq;

describe("the import finds the files an icon's record names", () => {
  it("also when the record's path has other folders in front of the dated one", async () => {
    const folder = temp();
    files(path.join(folder, "_split_output", DAY));
    const l = await lib(icon("a", folder, { front: "Picked/_split_output/" }), icon("b", folder, { front: "_split_output/work_6/" }));
    for (const id of ["a", "b"]) expect([id, pairs(l)[id].earlier, pairs(l)[id].pictures?.length]).toEqual([id, [2, 1], 3]);
  });

  it("a copy without pictures takes them from the folder it was made in: only where the AI source is exactly the one the record names", async () => {
    const here = temp(), there = temp(), fingerprint = files(path.join(there, "_split_output", DAY));
    mkdirSync(path.join(here, "_split_output", DAY), { recursive: true });
    const first = icon("first", there);
    const l = await lib(first, icon("copy", here, { fingerprint }), icon("other", here, { fingerprint: "9:1" }));
    expect([pairs(l).copy.earlier, pairs(l).copy.pictures?.length]).toEqual([[2, 1], 3]);
    expect([pairs(l).other.earlier, pairs(l).other.pictures]).toEqual([[], undefined]); // the same name is no proof
  });
});

describe("a style icon whose base icon is not in the database", () => {
  const STYLE = `${DAY}/_wiggle`;
  /** The base record beside its picture, as 📁 Folders writes it; `preferred`: the regenerated picture it shows. */
  const baseRecord = (preferred: number | null) => JSON.stringify({ v: 2, pair: { id: "moved-since" }, ai: { relPath: `${DAY}/sun.png` }, imagePreferred: preferred, imageVersions: [{ version: 2, file: `${DAY}/sun_v2.png`, status: "done" }] });
  const styled = (id: string, folder: string) => { const i = icon(id, folder, { name: "sun_v2_wiggle" }); return { ...i, pair: { ...i.pair, ai: { relPath: `${STYLE}/sun_v2_wiggle.png`, name: "sun_v2_wiggle.png", fingerprint: "" }, source: null, imageVersions: [], versions: [] } }; };
  const ready = (preferred: number | null, stem = "sun") => {
    const folder = temp(), at = path.join(folder, "_split_output", DAY);
    files(at); mkdirSync(path.join(at, "_wiggle")); writeFileSync(path.join(at, "_wiggle", "sun_v2_wiggle.png"), PNG(50));
    writeFileSync(path.join(at, `${stem}.svg.json`), baseRecord(preferred));
    writeFileSync(path.join(at, "sun_v1.svg.json"), "no record at all");
    return folder;
  };

  it("brings the base icon's main picture with it, for the Base · Stroke preview", async () => {
    const l = await lib(styled("base~wiggle", ready(2)));
    expect(pairs(l)["base~wiggle"].pictures?.sort()).toEqual([`${STYLE}/sun_v2_wiggle.png`, `${DAY}/sun_v2.png`]);
    expect(picture(l, "base~wiggle", `${DAY}/sun_v2.png`)).toEqual(PNG(2));
    const original = await lib(styled("base~wiggle", ready(null)));
    expect(picture(original, "base~wiggle", `${DAY}/sun.png`)).toEqual(PNG(1));
  });

  it("not another icon's, and none when the base icon is there itself", async () => {
    const l = await lib(styled("base~wiggle", ready(2, "su")));
    expect(pairs(l)["base~wiggle"].pictures).toEqual([`${STYLE}/sun_v2_wiggle.png`]);
    const folder = ready(2), both = await lib(icon("base", folder), styled("base~wiggle", folder));
    expect(pairs(both)["base~wiggle"].pictures).toEqual([`${STYLE}/sun_v2_wiggle.png`]);
  });
});

describe("a version is taken out", () => {
  const ready = async () => { const folder = temp(); files(path.join(folder, DAY)); return lib(icon("a", folder)); };

  it("an earlier one is not offered any more; Undo and Redo, and nothing brings it back but them", async () => {
    const l = await ready(), out = l.takeOutPart({ id: "a", kind: "svg", name: 1 });
    expect([pairs(l).a.earlier, shownNow(l, "a")]).toEqual([[2], 3]);
    await l.importIconFiles(["a"]);
    expect(pairs(l).a.earlier).toEqual([2]);
    expect(l.stepPart({ seq: seqOf(out), back: true })).toEqual({ id: "a" });
    expect(pairs(l).a.earlier).toEqual([2, 1]);
    l.stepPart({ seq: seqOf(out), back: false });
    expect(pairs(l).a.earlier).toEqual([2]);
  });

  it("the one it shows: the version named takes its place; Undo shows it again", async () => {
    const l = await ready(), out = l.takeOutPart({ id: "a", kind: "svg", name: 3, show: 2 });
    expect([shownNow(l, "a"), drawingOf(l, "a"), pairs(l).a.earlier]).toEqual([2, svg(2), [1]]);
    l.stepPart({ seq: seqOf(out), back: true });
    expect([shownNow(l, "a"), drawingOf(l, "a"), pairs(l).a.earlier]).toEqual([3, svg(3), [2, 1]]);
    l.stepPart({ seq: seqOf(out), back: false });
    expect([shownNow(l, "a"), pairs(l).a.earlier]).toEqual([2, [1]]);
  });

  it("not the shown one without another in its place, and nothing half done when that one is not there", async () => {
    const l = await ready();
    expect(() => l.takeOutPart({ id: "a", kind: "svg", name: 3 })).toThrow(/only drawing/);
    expect(() => l.takeOutPart({ id: "a", kind: "svg", name: 3, show: 9 })).toThrow(/does not have that drawing/);
    expect(() => l.takeOutPart({ id: "nobody", kind: "svg", name: 1 })).toThrow(/does not have this icon/);
    expect([shownNow(l, "a"), pairs(l).a.earlier]).toEqual([3, [2, 1]]);
  });

  it("a number that is drawn anew is there again", async () => {
    const folder = temp();
    files(path.join(folder, DAY));
    const l = await lib(icon("a", folder));
    l.takeOutPart({ id: "a", kind: "svg", name: 3, show: 2 });
    l.putIcons([{ ...icon("a", folder), svg: svg(33) }]); // approved again on 📁 Folders
    l.showIconVersion({ id: "a", version: 1 });
    expect(pairs(l).a.earlier).toEqual([3, 2]);
  });

  it("an icon that left and comes back with that number has it", async () => {
    const folder = temp();
    files(path.join(folder, DAY));
    const l = await lib(icon("a", folder));
    l.takeOutPart({ id: "a", kind: "svg", name: 3, show: 2 });
    expect(l.removeIcons(["a"])).toBe(1);
    l.putIcons([icon("a", folder)]);
    l.showIconVersion({ id: "a", version: 1 });
    expect(pairs(l).a.earlier).toEqual([3, 2]);
  });
});

describe("an AI picture", () => {
  const V2 = `${DAY}/sun_v2.png`, AI = `${DAY}/sun.png`;
  const ready = async (...more: Array<Record<string, unknown>>) => { const folder = temp(); files(path.join(folder, DAY)); return lib(icon("a", folder), ...more.map((m) => ({ ...m, folder }))); };

  it("another one is chosen as the AI source; the icon's own \"saved at\" stays", async () => {
    const l = await ready(), at = () => (l.listIcons(["a"]) as Array<{ updatedAt: string }>)[0].updatedAt, was = at();
    l.choosePicture({ id: "a", version: null });
    expect([pairs(l).a.pair.imagePreferred, at()]).toEqual([null, was]);
    l.choosePicture({ id: "a", version: 2 });
    expect(pairs(l).a.pair.imagePreferred).toBe(2);
    expect(() => l.choosePicture({ id: "a", version: 7 })).toThrow(/does not have that picture/);
  });

  it("is taken out and comes back", async () => {
    const l = await ready(), out = l.takeOutPart({ id: "a", kind: "picture", name: V2 });
    expect(pairs(l).a.pictures?.sort()).toEqual([`${DAY}/sheet.png`, AI]);
    l.stepPart({ seq: seqOf(out), back: true });
    expect(pairs(l).a.pictures).toHaveLength(3);
  });

  it("is pasted over, also where the icon's styles show the same picture; Undo has the old one, an import does not", async () => {
    const l = await ready(icon("a~wiggle", ""), icon("ab", "")), NEW = PNG(99);
    const out = l.replacePicture({ id: "a", path: AI, base64: NEW.toString("base64") });
    expect([picture(l, "a", AI), picture(l, "a~wiggle", AI), picture(l, "ab", AI)]).toEqual([NEW, NEW, PNG(1)]);
    await l.importIconFiles(["a"]);
    expect(picture(l, "a", AI)).toEqual(NEW);
    l.stepPart({ seq: seqOf(out), back: true });
    expect([picture(l, "a", AI), picture(l, "a~wiggle", AI)]).toEqual([PNG(1), PNG(1)]);
    expect(() => l.replacePicture({ id: "a", path: AI, base64: Buffer.from("<svg/>").toString("base64") })).toThrow(/PNG/);
    expect(() => l.replacePicture({ id: "a", path: "no/such.png", base64: NEW.toString("base64") })).toThrow(/does not have this picture/);
    expect(l.replacePicture({ id: "a", path: AI, base64: PNG(1).toString("base64") })).toEqual({ id: "a", seq: null }); // the very same picture
  });

  it("each change is a line of the history that can be reverted, and the revert too", async () => {
    const l = await ready(), lines = () => (l.listChanges({}) as Array<{ seq: number; kind: string; name: string; op: string }>).filter((c) => c.kind === "icon-part");
    l.takeOutPart({ id: "a", kind: "picture", name: V2 });
    expect(lines().map((c) => [c.name, c.op])).toEqual([["Icon a", "changed"]]);
    expect(l.revertChange(lines()[0].seq)).toMatchObject({ ok: true, id: "a" });
    expect(pairs(l).a.pictures).toHaveLength(3);
    l.revertChange(lines()[0].seq);
    expect(pairs(l).a.pictures).toHaveLength(2);
    expect(() => l.stepPart({ seq: 99_999, back: true })).toThrow(/not in the journal/);
  });
});
