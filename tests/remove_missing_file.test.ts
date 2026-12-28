// @vitest-environment happy-dom
// remove_missing_file.test.ts — "Remove" works also when an icon's file is not in the folder (2026-12-26, svg/declineitems.ts,
// svg/reviewundo.ts; docs/current/sor/remove-without-file.md). User: "if file is not available in folder it still should be
// able to remove it from DB and make correct changes in folders and in DB". On 📁 Folders what can be written in the folder is
// written, the list and the database follow in every case, and a folder the browser may not read is never taken for a
// missing file. On 🗄 Database no folder is looked for at all: the icon leaves the database (2026-12-28).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadHandles } from "../src/batch/store";
import type { HistoryEntry } from "../src/lib/history";
import { withReview } from "../src/lib/pairmeta";
import { pairId } from "../src/lib/pairing";
import type { ExportedItem } from "../src/lib/stockupload/types";
import { syncReviewsToLibrary } from "../src/library/approvalsync";
import { loadMetaAt, saveMetaAt } from "../src/selection/pairstore";
import { applyEntry } from "../src/state/apply";
import { setLibraryMode } from "../src/state/librarymode";
import { bootTabRoot, TAB_ROOTS } from "../src/state/tabroot";
import { applySvgReviewPatch, onSvgReviewsWritten, type SvgReviewRec } from "../src/svg/reviewundo";
import { removeStockItems } from "../src/stockupload/removerows";
import { removeUploadRows } from "../src/upload/removerows";
import type { UploadRow } from "../src/upload/types";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { pairFile } from "./helpers/pairfile";

vi.mock("../src/batch/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/batch/store")>();
  return { ...actual, loadHandles: vi.fn(async () => null), saveHandles: vi.fn(async () => undefined) };
});

const dirOf = (n: string) => `icons/${n}`, metaOf = (n: string) => `${dirOf(n)}/${n}_AI.svg.json`, idOf = (n: string) => pairId(dirOf(n), n, "");

function folderAt(root: FakeDir, path: string): FakeDir {
  let cur = root;
  for (const seg of path.split("/")) { const next = cur.children.get(seg) ?? new FakeDir(seg); cur.children.set(seg, next); cur = next as FakeDir; }
  return cur;
}
async function library(names: string[], name = "root"): Promise<FakeDir> {
  const root = new FakeDir(name);
  for (const n of names) {
    folderAt(root, dirOf(n)).children.set(`${n}_AI.png`, new FakeFile(`${n}_AI.png`, 3, 1000, "png"));
    await saveMetaAt(root, metaOf(n), withReview(pairFile(dirOf(n), `${n}_AI.png`), "approved"));
  }
  return root;
}
const stored = (by: Record<string, unknown>) => { vi.mocked(loadHandles).mockImplementation(async (key: string) => (by[key] === undefined ? null : { source: by[key] as never })); };
const reviewOf = async (root: FakeDir, n: string) => (await loadMetaAt(root, metaOf(n))).meta?.review ?? null;
const row = (n: string) => ({ source: { id: idOf(n), metaPath: metaOf(n), svgName: `${n}_AI.svg` }, running: null }) as unknown as UploadRow;
const item = (n: string, over: Partial<ExportedItem> = {}) => ({ id: idOf(n), stem: n, exportDir: `${dirOf(n)}/export`, recordPath: `${dirOf(n)}/export/export.json`, record: { pair: { id: idOf(n), base: n, suffix: "", dir: dirOf(n) } }, source: null, ...over }) as unknown as ExportedItem;

function sink() {
  const pushed: HistoryEntry[] = [], said: Array<{ msg: string; err: boolean }> = [];
  return { pushed, said, last: () => said.at(-1)!, say: (msg: string, err = false) => { said.push({ msg, err }); }, hist: { push: (e: unknown) => { pushed.push(e as HistoryEntry); } } };
}

let calls: Array<{ path: string; body: Record<string, unknown> }>, heard: SvgReviewRec[], syncs: Promise<unknown>[], off: () => void;
const asked = (path: string) => calls.filter((c) => c.path === path).map((c) => c.body);
beforeEach(async () => {
  localStorage.clear(); setLibraryMode("folder"); stored({});
  for (const tab of TAB_ROOTS) await bootTabRoot(tab, { show: () => undefined, scan: () => undefined }); // no tab shows a folder
  calls = []; heard = []; syncs = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const at = { path: new URL(url).pathname, body: init?.body === undefined ? {} : JSON.parse(String(init.body)) as Record<string, unknown> };
    calls.push(at);
    return new Response(JSON.stringify({ ok: true, available: true, saved: 1, removed: 1, icons: at.body.icons ?? {}, packages: at.body.packages ?? {} }), { status: 200 });
  }));
  off = onSvgReviewsWritten((recs) => { heard.push(...recs); syncs.push(syncReviewsToLibrary(recs)); }); // as the shell does
});
afterEach(() => { off(); vi.unstubAllGlobals(); });

describe("Remove in SVG to upload", () => {
  it("a tab that works in Generate SVG's folder, having none of its own, writes there", async () => {
    const root = await library(["cat"]), s = sink();
    stored({ __svg__: root }); // the user's case: every Remove said "the folder is not available"
    expect(await removeUploadRows({ rows: [row("cat")], say: s.say, hist: s.hist }, [idOf("cat")])).toBe(true);
    expect(await reviewOf(root, "cat")).toBe("declined");
    await applyEntry(s.pushed[0], s.pushed[0].before);
    expect(await reviewOf(root, "cat")).toBe("approved");
  });

  it("writes in the folder the list came from, also when Generate SVG has moved to another one since", async () => {
    const shown = await library(["cat"]), other = await library(["dog"], "other"), s = sink();
    stored({ __svg__: shown });
    await bootTabRoot("upload", { show: () => undefined, scan: () => undefined });
    stored({ __svg__: other });
    expect(await removeUploadRows({ rows: [row("cat")], say: s.say, hist: s.hist }, [idOf("cat")])).toBe(true);
    expect(await reviewOf(shown, "cat")).toBe("declined");
  });

  it("an item that is declined already leaves the list and the database all the same", async () => {
    const root = await library(["cat"]), s = sink();
    await saveMetaAt(root, metaOf("cat"), withReview(pairFile(dirOf("cat"), "cat_AI.png"), "declined"));
    stored({ __upload__: root });
    expect(await removeUploadRows({ rows: [row("cat")], say: s.say, hist: s.hist }, [idOf("cat")])).toBe(true);
    expect(heard.map((r) => [r.id, r.review])).toEqual([[idOf("cat"), "declined"]]);
    await Promise.all(syncs);
    expect(asked("/library/icons/remove")).toEqual([{ ids: [idOf("cat")], declined: [idOf("cat")] }]); // `declined`: with its finished files
  });

  it("a file that is gone: the list and the database follow, nothing is made in the folder, and Undo brings both back", async () => {
    const root = await library(["cat", "dog"]), s = sink();
    (root.children.get("icons") as FakeDir).children.delete("cat");
    stored({ __upload__: root });
    expect(await removeUploadRows({ rows: [row("cat"), row("dog")], say: s.say, hist: s.hist }, [idOf("cat"), idOf("dog")])).toBe(true);
    expect([...(root.children.get("icons") as FakeDir).children.keys()]).toEqual(["dog"]);
    expect(await reviewOf(root, "dog")).toBe("declined");
    expect(heard.map((r) => r.id).sort()).toEqual([idOf("cat"), idOf("dog")].sort());
    expect(s.last()).toMatchObject({ err: false });
    expect(s.last().msg).toMatch(/Removed 2 items — declined in Generate SVG; for 1 no file was found in the folder, so only the list changed/);
    await Promise.all(syncs);
    expect(asked("/library/icons/remove").flatMap((b) => b.ids as string[]).sort()).toEqual([idOf("cat"), idOf("dog")].sort());
    expect(asked("/library/icons/remove").flatMap((b) => b.declined as string[]).sort()).toEqual([idOf("cat"), idOf("dog")].sort());
    heard = [];
    expect(await applyEntry(s.pushed[0], JSON.parse(JSON.stringify(s.pushed[0].before)))).toBe(true);
    await Promise.all(syncs);
    expect(heard.map((r) => r.id).sort()).toEqual([idOf("cat"), idOf("dog")].sort());
    expect(asked("/library/restore")).toEqual(expect.arrayContaining([expect.objectContaining({ icons: [idOf("cat")] })]));
    expect(asked("/library/restore").flatMap((b) => b.packages as string[]).sort()).toEqual([idOf("cat"), idOf("dog")].sort());
  });

  it("a folder the browser may not read is not a missing file: nothing is removed anywhere", async () => {
    const root = await library(["cat"]), s = sink();
    const locked = Object.assign(new FakeDir("root"), { queryPermission: async () => "prompt", requestPermission: async () => "denied" });
    stored({ __upload__: locked });
    expect(await removeUploadRows({ rows: [row("cat")], say: s.say, hist: s.hist }, [idOf("cat")])).toBe(false);
    expect(s.last().err).toBe(true);
    // the same when nobody was asked (an Undo or Redo)
    expect(await applyEntry({ type: "svgReview", ids: [idOf("cat")] } as unknown as HistoryEntry, { recs: [{ id: idOf("cat"), review: "declined", at: { handleKey: "__upload__", metaPath: metaOf("cat") } }] }).catch(() => false)).toBe(false);
    expect([heard, s.pushed, asked("/library/icons/remove")]).toEqual([[], [], []]);
    expect(await reviewOf(root, "cat")).toBe("approved");
  });

  it("a file that cannot be written keeps its row, with the reason; the others leave", async () => {
    const root = await library(["cat", "dog"]), s = sink(), cat = folderAt(root, dirOf("cat"));
    cat.getFileHandle = ((get) => async (name: string, o?: { create?: boolean }) => { if (o?.create === true) throw new DOMException("in use", "NoModificationAllowedError"); return get(name, o); })(cat.getFileHandle.bind(cat)) as typeof cat.getFileHandle;
    stored({ __upload__: root });
    expect(await removeUploadRows({ rows: [row("cat"), row("dog")], say: s.say, hist: s.hist }, [idOf("cat"), idOf("dog")])).toBe(true);
    expect(heard.map((r) => r.id)).toEqual([idOf("dog")]);
    expect(s.pushed[0].ids).toEqual([idOf("dog")]);
    expect(s.last()).toMatchObject({ err: true });
    expect(s.last().msg).toMatch(/Removed 1 item.*1 was not removed.*could not be written/);
  });

  it("an item that changed nothing anywhere is not announced", async () => {
    stored({ __upload__: await library(["dog"]) });
    expect(await applySvgReviewPatch({ recs: [{ id: idOf("cat"), review: "declined", at: { handleKey: "__upload__", metaPath: metaOf("cat") } }] })).toBe(false);
    expect([heard, syncs]).toEqual([[], []]);
  });

  it("on Folders, with no folder at all, there is nothing to change: refused with the reason", async () => {
    setLibraryMode("folder");
    const s = sink();
    expect(await removeUploadRows({ rows: [row("cat")], say: s.say, hist: s.hist }, [idOf("cat")])).toBe(false);
    expect(s.last()).toMatchObject({ err: true });
    expect(s.last().msg).toMatch(/Nothing was removed.*no folder is open/);
  });
});

describe("Remove on 🗄 Database", () => {
  const tab = (s: ReturnType<typeof sink>, items: ExportedItem[]) => ({ items, uploading: false, say: s.say, hist: s.hist });
  let root: FakeDir;
  beforeEach(async () => { root = await library(["cat"]); stored({ __svg__: root, __upload__: root, __stock_upload__: root }); vi.mocked(loadHandles).mockClear(); setLibraryMode("database"); });
  afterEach(async () => {
    expect(vi.mocked(loadHandles)).not.toHaveBeenCalled(); // no folder was looked for…
    expect(await reviewOf(root, "cat")).toBe("approved"); // …and the file that is there is as it was
  });

  it("SVG to upload: the icon and its finished files leave the database, one Undo brings both back", async () => {
    const s = sink();
    expect(await removeUploadRows({ rows: [row("cat")], say: s.say, hist: s.hist }, [idOf("cat")])).toBe(true);
    expect(asked("/library/icons/remove")).toEqual([{ ids: [idOf("cat")], declined: [idOf("cat")] }]); // in one step (leaving.mjs)
    expect(s.last()).toEqual({ err: false, msg: "Removed 1 item — taken out of the database (Undo brings it back)" });
    expect(s.pushed).toHaveLength(1);
    expect(JSON.stringify(s.pushed[0])).not.toContain("metaPath"); // nothing of it names a file
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      const at = { path: new URL(url).pathname, body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown> };
      calls.push(at);
      return new Response(JSON.stringify({ ok: true, icons: at.path === "/library/restore" ? at.body.icons : [], packages: [] }), { status: 200 });
    }));
    expect(await applyEntry(s.pushed[0], JSON.parse(JSON.stringify(s.pushed[0].before)))).toBe(true);
    expect(asked("/library/restore")).toEqual([{ icons: [idOf("cat")], packages: [idOf("cat")] }]);
    await Promise.all(syncs);
    expect(asked("/library/icons/put")).toEqual([]);
  });

  it("Upload: the same", async () => {
    const s = sink();
    expect(await removeStockItems(tab(s, [item("cat")]), [idOf("cat")])).toBe(true);
    expect(asked("/library/icons/remove")).toEqual([{ ids: [idOf("cat")], declined: [idOf("cat")] }]);
  });

  it("a sheet has no icon file: its files leave the database", async () => {
    const s = sink();
    const sheet = item("cat", { id: "sheet-1", recordPath: "_artboard_sheets/set/export/export.json", exportDir: "_artboard_sheets/set/export" } as Partial<ExportedItem>);
    expect(await removeStockItems(tab(s, [sheet]), ["sheet-1"])).toBe(true);
    expect(asked("/library/icons/remove")).toEqual([{ ids: ["sheet-1"], declined: ["sheet-1"] }]);
  });

  it("files saved under another id (an older root folder) leave with their item", async () => {
    const s = sink();
    expect(await removeStockItems(tab(s, [item("cat", { id: "pair_old" })]), ["pair_old"])).toBe(true);
    expect(asked("/library/icons/remove").flatMap((b) => b.declined as string[]).sort()).toEqual([idOf("cat"), "pair_old"].sort());
    expect(s.last().msg).toMatch(/Removed 1 item /);
  });

  it("a database that does not answer: the reason, and nothing is removed", async () => {
    const s = sink();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    expect(await removeUploadRows({ rows: [row("cat")], say: s.say, hist: s.hist }, [idOf("cat")])).toBe(false);
    expect(s.last()).toMatchObject({ err: true });
    expect(s.last().msg).toMatch(/Nothing was removed — .*helper is not running/);
    expect([heard, s.pushed]).toEqual([[], []]);
  });
});

it("on Folders an export in Upload without its pair file is refused: only the folder could be changed", async () => {
  const s = sink();
  expect(await removeStockItems({ items: [item("cat")], uploading: false, say: s.say, hist: s.hist }, [idOf("cat")])).toBe(false);
  expect(heard).toEqual([]);
});
