// @vitest-environment node
// bridge_library_journal.test.ts — every write to the library database can be
// undone (2026-12-18, user: "history should work smooth with SQLite, able to
// undo any operation that was written"; docs/current/sor/library-db.md
// "History"). The database keeps a journal: for each item a write really
// changed, what it was before and what it became. Reverting a journal entry
// puts the "before" back — and is itself journaled, so a revert can be
// reverted (redo). A save that changes nothing leaves no entry.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { openLibrary } from "../tools/bridge/library/db.mjs";
// @ts-expect-error — a plain .mjs module of the helper
import { JOURNAL_KEEP } from "../tools/bridge/library/journal.mjs";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';
const made: string[] = [];
const open: Array<{ close: () => void }> = [];
afterEach(() => {
  for (const lib of open.splice(0)) lib.close();
  for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
});
async function lib() {
  const d = mkdtempSync(path.join(tmpdir(), "journal-"));
  made.push(d);
  const got = await openLibrary(path.join(d, "library.sqlite"));
  if (!got.ok) throw new Error(got.reason);
  open.push(got.lib);
  return got.lib;
}
const icon = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: `${id}_AI`, label: id, style: "base", category: "ui", svg: SVG, fingerprint: "10:100", version: 1, title: `${id} icon`, description: "", tags: ["a"],
  pair: { id }, exportRecord: null, index: null, usage: [{ artboardId: "art-9", at: "2026-12-01T00:00:00.000Z" }], sourceRoot: "lib", sourcePath: `ui/${id}_AI.svg`,
  approvedAt: "2026-12-18T10:00:00.000Z", asset: { id, label: id }, ...over,
});
const tpl = (id: string, n: number) => ({ id, name: `T${n}`, folder: null, json: { id, n } });
const board = (id: string, exportedAt: string | null, placedIds: string[]) => ({ id, templateId: "tpl-1", name: id, folder: null, exportedAt, uploadName: null, json: { id, placedIds } });
type Change = { seq: number; kind: string; id: string; op: string };
const ops = (l: { listChanges: (o?: object) => Change[] }) => l.listChanges().map((c) => `${c.kind}:${c.id}:${c.op}`);

describe("the journal", () => {
  it("names each real change, newest first; a save that changes nothing leaves no entry", async () => {
    const l = await lib();
    l.putTemplates({ items: [tpl("tpl-1", 1)] });
    l.putTemplates({ items: [tpl("tpl-1", 1)] }); // the same again
    l.putTemplates({ items: [tpl("tpl-1", 2)] });
    l.putTemplates({ items: [], remove: ["tpl-1", "never-there"] });
    expect(ops(l)).toEqual(["template:tpl-1:removed", "template:tpl-1:changed", "template:tpl-1:added"]);
    expect(l.listChanges({ limit: 1 })).toHaveLength(1);
    expect(l.listChanges().map((c: { name: string }) => c.name)).toEqual(["T2", "T2", "T1"]); // each line names its item
  });

  it("reverting puts the 'before' back — a removal, a change and an addition — and a revert can itself be reverted", async () => {
    const l = await lib();
    l.putTemplates({ items: [tpl("tpl-1", 1)] });
    l.putTemplates({ items: [tpl("tpl-1", 2)] });
    l.putTemplates({ items: [], remove: ["tpl-1"] });
    const [removed, changed, added] = l.listChanges();
    expect(l.revertChange(removed.seq)).toMatchObject({ ok: true });
    expect(l.listTemplates().map((t: { json: { n: number } }) => t.json.n)).toEqual([2]);
    expect(l.revertChange(changed.seq)).toMatchObject({ ok: true });
    expect(l.listTemplates().map((t: { json: { n: number } }) => t.json.n)).toEqual([1]);
    expect(l.revertChange(added.seq)).toMatchObject({ ok: true });
    expect(l.listTemplates()).toEqual([]);
    const redo = l.listChanges()[0]; // the revert of the addition is the newest entry
    expect(redo.op).toBe("removed");
    l.revertChange(redo.seq);
    expect(l.listTemplates().map((t: { json: { n: number } }) => t.json.n)).toEqual([1]);
    expect(l.revertChange(999999)).toEqual({ ok: false, reason: "that change is not in the journal (any more)" });
  });

  it("an icon comes back whole after its removal is reverted: SVG code, words, documents, usage", async () => {
    const l = await lib();
    l.putIcons([icon("apple")]);
    const before = { row: l.listIcons()[0], svg: l.iconSvgs(["apple"]), docs: l.iconDocs("apple") };
    expect(l.removeIcons(["apple", "nope"])).toBe(1);
    expect(l.listIcons()).toEqual([]);
    expect(l.status().counts.usage).toBe(0);
    l.revertChange(l.listChanges()[0].seq);
    const after = { row: l.listIcons()[0], svg: l.iconSvgs(["apple"]), docs: l.iconDocs("apple") };
    expect({ ...after.row, updatedAt: "" }).toEqual({ ...before.row, updatedAt: "" });
    expect(after.svg).toEqual(before.svg);
    expect(after.docs).toEqual(before.docs);
  });

  it("reverting an icon's replacement brings the earlier version back", async () => {
    const l = await lib();
    l.putIcons([icon("apple")]);
    l.putIcons([icon("apple", { svg: SVG.replace("M3 3", "M9 9"), version: 2, title: "redrawn" })]);
    l.revertChange(l.listChanges()[0].seq);
    expect(l.listIcons()[0]).toMatchObject({ version: 1, title: "apple icon" });
    expect(l.iconSvgs(["apple"]).apple).toBe(SVG);
  });

  it("an artboard's export is undone with its usage", async () => {
    const l = await lib();
    l.putIcons([icon("apple", { usage: [] })]);
    l.putArtboards({ items: [board("art-1", null, ["apple"])] });
    l.putArtboards({ items: [board("art-1", "2026-12-10T00:00:00.000Z", ["apple"])] });
    expect(l.listIcons()[0].usedIn).toEqual(["art-1"]);
    l.revertChange(l.listChanges()[0].seq);
    expect(l.listArtboards()[0].exportedAt).toBeNull();
    expect(l.listIcons()[0].usedIn).toEqual([]);
  });

  it("keeps only the newest entries", async () => {
    const l = await lib();
    for (let n = 0; n < JOURNAL_KEEP + 5; n += 1) l.putTemplates({ items: [tpl("tpl-1", n)] });
    const all = l.listChanges({ limit: JOURNAL_KEEP + 100 });
    expect(all).toHaveLength(JOURNAL_KEEP);
    expect(all[0].op).toBe("changed");
  }, 60000);

  // 2027-01-01: the app made 716 finished files by itself and a tool filled 739 sheets; 182 icons declined an hour before could not come back
  it("what was removed can come back however much was changed since: removals have room of their own", async () => {
    const l = await lib();
    l.putIcons([icon("apple", { usage: [] })]);
    l.removeIcons(["apple"]);
    const gone = l.listChanges()[0].seq;
    for (let n = 0; n < JOURNAL_KEEP + 5; n += 1) l.putTemplates({ items: [tpl("tpl-1", n)] });
    l.trimJournal();
    const all = l.listChanges({ limit: JOURNAL_KEEP + 100 });
    expect([all.length, all.at(-1)]).toEqual([JOURNAL_KEEP + 1, expect.objectContaining({ seq: gone, id: "apple", op: "removed" })]);
    expect(l.restoreRemoved({ icons: ["apple"] }).icons).toEqual(["apple"]);
  }, 60000);

  it("of the removals too only the newest are kept", async () => {
    const l = await lib(), some = Array.from({ length: JOURNAL_KEEP + 5 }, (_, n) => tpl(`t-${n}`, n));
    l.putTemplates({ items: some });
    l.putTemplates({ items: [], remove: some.map((t) => t.id) });
    for (let n = 0; n < JOURNAL_KEEP; n += 1) l.putTemplates({ items: [tpl("tpl-1", n)] });
    l.trimJournal();
    const gone = l.listChanges({ limit: JOURNAL_KEEP * 2 }).filter((c: Change) => c.op === "removed");
    expect([gone.length, gone.at(-1).id]).toEqual([JOURNAL_KEEP, "t-5"]);
  }, 60000);
});
