// @vitest-environment happy-dom
// library_db_notes.test.ts — is a row's icon in the library database, not in it, or changed since it was saved
// (2026-12-24, src/library/dbnotes.ts; user: "it should say clear in row … if it in DB now or it not. Or it was updated
// and need to be resaved"). Decided by the SVG file's size and time; only when they differ are the texts compared.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dbNoteOf, noteRows, refreshSaved, resetDbNotes, type NoteIo, type ShownSvg } from "../src/library/dbnotes";

let db: Record<string, { version: number; fingerprint: string; svg: string }> = {};
let answer = 200, asked: string[] = [], askedIds: (string[] | undefined)[] = [], olderHelper = false;
beforeEach(() => {
  localStorage.clear(); resetDbNotes(); db = {}; answer = 200; asked = []; askedIds = []; olderHelper = false;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const at = new URL(url).pathname, body = JSON.parse(String(init?.body ?? "{}")) as { ids?: string[] };
    asked.push(at);
    if (answer !== 200) return new Response(JSON.stringify({ ok: false, reason: "no" }), { status: answer });
    if (at === "/library/icons/saved") askedIds.push(body.ids);
    const wanted = body.ids === undefined || olderHelper ? Object.entries(db) : Object.entries(db).filter(([id]) => body.ids!.includes(id));
    if (at === "/library/icons/saved") return new Response(JSON.stringify({ ok: true, icons: Object.fromEntries(wanted.map(([id, i]) => [id, [i.version, i.fingerprint, "2026-12-24T19:42:03.780Z"]])) }));
    return new Response(JSON.stringify({ ok: true, svgs: Object.fromEntries((body.ids ?? []).flatMap((id) => (db[id] ? [[id, db[id].svg]] : []))) }));
  }));
});
afterEach(() => { vi.unstubAllGlobals(); });

const files: Record<string, { stamp: string; text: string }> = {};
const reads: string[] = [];
const io: NoteIo = { stampOf: async (p) => files[p]?.stamp ?? null, textOf: async (p) => { reads.push(p); return files[p]?.text ?? null; } };
const row = (id: string, over: Partial<ShownSvg> = {}): ShownSvg => ({ id, path: `${id}.svg`, stamp: "10:100", ...over });
const states = (...ids: string[]) => ids.map((id) => dbNoteOf(id)?.state ?? null);

// 2026-12-26: 653 changed icons were opened one by one through the browser while the user moved the mouse
describe("the texts to compare are read together", () => {
  const opened: string[][] = []; let closed = 0;
  const together: NoteIo = { stampOf: io.stampOf, textOf: async () => { throw new Error("one by one"); },
    together: async (paths) => { opened.push([...paths]); return { textOf: async (p) => files[p]?.text ?? null, close: () => { closed += 1; } }; } };
  beforeEach(() => { opened.length = 0; closed = 0; });
  it("one look for all groups, only at the files that differ, closed at the end", async () => {
    for (let i = 0; i < 120; i += 1) { db[`i${i}`] = { version: 1, fingerprint: i < 10 ? "10:100" : "9:9", svg: "S" }; files[`i${i}.svg`] = { stamp: "10:100", text: i === 11 ? "other" : "S" }; }
    await refreshSaved();
    expect(await noteRows(Array.from({ length: 120 }, (_, i) => row(`i${i}`)), together)).toBe(true);
    expect(opened.map((p) => p.length)).toEqual([110]);
    expect(states("i0", "i10", "i11", "i119")).toEqual(["in", "in", "changed", "in"]);
    expect(closed).toBe(1);
  });
  it("nothing differs: nothing is opened; a newer question ends the older one, and its look is closed", async () => {
    db = { apple: { version: 1, fingerprint: "10:100", svg: "A" }, bread: { version: 1, fingerprint: "9:9", svg: "B" } }; files["bread.svg"] = { stamp: "10:100", text: "B" };
    await refreshSaved();
    await noteRows([row("apple")], together);
    expect(opened).toEqual([]);
    const [old, now] = await Promise.all([noteRows([row("bread")], together), noteRows([row("bread")], together)]);
    expect([old, now, closed]).toEqual([false, true, 2]);
    expect(states("bread")).toEqual(["in"]);
  });
});

// 2026-12-25: every approval or decline asked for all icons again
describe("after a decision only its icons are asked for", () => {
  it.each([false, true])("a saved one is in, a removed one is out, the rest stays (a helper that always answers everything: %s)", async (older) => {
    olderHelper = older;
    db = { apple: { version: 1, fingerprint: "10:100", svg: "A" }, bread: { version: 1, fingerprint: "10:100", svg: "B" } };
    await refreshSaved();
    delete db.apple; db.cake = { version: 1, fingerprint: "10:100", svg: "C" };
    await refreshSaved(["apple", "cake"]);
    await noteRows([row("apple"), row("bread"), row("cake")], io);
    expect(states("apple", "bread", "cake")).toEqual(["out", "in", "in"]);
    expect(askedIds).toEqual([undefined, ["apple", "cake"]]);
  });
  it("two decisions at once lose neither; without a first answer everything is asked", async () => {
    await refreshSaved(["apple"]);
    expect(askedIds).toEqual([undefined]);
    db = { apple: { version: 1, fingerprint: "10:100", svg: "A" }, bread: { version: 1, fingerprint: "10:100", svg: "B" } };
    await Promise.all([refreshSaved(["apple"]), refreshSaved(["bread"])]);
    await noteRows([row("apple"), row("bread")], io);
    expect(states("apple", "bread")).toEqual(["in", "in"]);
    askedIds = [];
    await refreshSaved(["cake"]);
    expect(askedIds).toEqual([["cake"]]);
  });
  it("a database that stopped answering is asked for everything once it is back", async () => {
    db = { apple: { version: 1, fingerprint: "10:100", svg: "A" } };
    await refreshSaved();
    answer = 503; await refreshSaved(["bread"]);
    answer = 200; await refreshSaved(["bread"]);
    await noteRows([row("apple")], io);
    expect(states("apple")).toEqual(["in"]);
  });
});

describe("what a row says about the database", () => {
  it("in it, not in it, or changed: the same file needs no reading", async () => {
    reads.length = 0;
    db = { apple: { version: 1, fingerprint: "10:100", svg: "A" }, bread: { version: 3, fingerprint: "9:90", svg: "B3" } };
    files["bread.svg"] = { stamp: "10:100", text: "B4" };
    await refreshSaved();
    await noteRows([row("apple"), row("bread"), row("cake"), row("dough", { path: "" })], io);
    expect(states("apple", "bread", "cake", "dough")).toEqual(["in", "changed", "out", "out"]);
    expect(dbNoteOf("bread")).toMatchObject({ version: 3, at: "2026-12-24T19:42:03.780Z" });
    expect(reads).toEqual(["bread.svg"]);
  });
  it("another time with the same text is not a change (a copied folder, an edit undone); it is compared once", async () => {
    reads.length = 0;
    db = { apple: { version: 1, fingerprint: "10:100", svg: "A" } };
    files["apple.svg"] = { stamp: "10:777", text: "A" };
    await refreshSaved();
    await noteRows([row("apple", { stamp: "10:777" })], io);
    await noteRows([row("apple", { stamp: "10:777" })], io);
    expect(states("apple")).toEqual(["in"]);
    expect(reads).toEqual(["apple.svg"]);
  });
  it("a file with no known stamp (made or edited since the scan) is looked at", async () => {
    db = { apple: { version: 1, fingerprint: "10:100", svg: "A" }, bread: { version: 1, fingerprint: "10:100", svg: "A" } };
    files["apple.svg"] = { stamp: "10:100", text: "A" }; files["bread.svg"] = { stamp: "12:900", text: "other" };
    await refreshSaved();
    await noteRows([row("apple", { stamp: null }), row("bread", { stamp: null })], io);
    expect(states("apple", "bread")).toEqual(["in", "changed"]);
  });
  it("a row in the database that shows no SVG any more has changed", async () => {
    db = { apple: { version: 1, fingerprint: "10:100", svg: "A" } };
    await refreshSaved();
    await noteRows([row("apple", { path: "", stamp: null })], io);
    expect(states("apple")).toEqual(["changed"]);
  });
  it("nothing is said while the database does not answer, or the helper is an older one", async () => {
    db = { apple: { version: 1, fingerprint: "10:100", svg: "A" } };
    await refreshSaved(); await noteRows([row("apple")], io);
    expect(states("apple")).toEqual(["in"]);
    answer = 404;
    await refreshSaved(); await noteRows([row("apple")], io);
    expect(states("apple")).toEqual([null]);
  });
  it("many different files are asked for in groups, not one by one", async () => {
    db = Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`i${i}`, { version: 1, fingerprint: "1:1", svg: "S" }]));
    for (let i = 0; i < 120; i++) files[`i${i}.svg`] = { stamp: "10:100", text: i % 2 === 0 ? "S" : "T" };
    await refreshSaved(); asked = [];
    await noteRows(Array.from({ length: 120 }, (_, i) => row(`i${i}`)), io);
    expect(states("i0", "i1", "i119")).toEqual(["in", "changed", "changed"]);
    expect(asked.length).toBeLessThanOrEqual(3);
  });
});
