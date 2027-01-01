// @vitest-environment happy-dom
// stockupload_old_files.test.tsx — finished files that are older than the icon's drawing (2026-12-26, the user's yes to "a
// warning in the Upload tab when the files are older than the drawing"). In Database mode the approved drawing is saved by
// itself, the finished SVG + EPS are not made again by themselves: the row and the confirmation say so. A warning, not a stop.
// Files of a single icon that was declined since are not uploaded at all, and both can be put right here (library_file_links).
import "fake-indexeddb/auto";
import { createHash } from "node:crypto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HistoryProvider } from "../src/state/HistoryProvider";
import { resetAppStore } from "../src/state/appstore";
import { setLibraryMode } from "../src/state/librarymode";
import { announceLibraryChanged } from "../src/library/approvalsync";
import { resetFileLinks } from "../src/library/filelinks";
import { resetPackageNotes } from "../src/library/packagenotes";
import { drawingsOf } from "../src/lib/library/drawingmark";
import type { FileLink } from "../src/lib/library/filelinks";
import { splitByDeleted } from "../src/lib/stockupload/deletedgate";
import { withFileLinks } from "../src/lib/stockupload/oldfiles";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newArtboard } from "../src/lib/svgBuilder/artboards";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import { newExportRecord } from "../src/lib/upload/export";
import { DEFAULT_UPLOAD_SETTINGS } from "../src/lib/upload/settings";
import { resetStockPresets, saveStockPresetState } from "../src/stockupload/presetstore";
import { resetFtpCredentialsForTests, saveFtpCredentials } from "../src/stockupload/keystore";
import StockUploadPanel from "../src/stockupload/StockUploadPanel";
import { applySvgReviewPatch } from "../src/svg/reviewundo";
import { resetLostSheets } from "../src/svgBuilder/lostsheets";
import { EPS_ONLY, packageOf } from "./helpers/factoryitems";
import { settle, waitUntil } from "./helpers/quiet";
import { startStateHelper, type StateHelper } from "./helpers/statedb";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("../src/batch/store", async (importOriginal) => ({ ...await importOriginal<typeof import("../src/batch/store")>(), saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) }));

const OLD = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M1 1h9"/></svg>', NEW = OLD.replace("h9", "h8");
const sha = (text: string) => createHash("sha256").update(text).digest("hex"), mark = (text: string) => sha(text).slice(0, 16);

describe("which files are older than the drawing", () => {
  const link = (state: FileLink["state"], over: Partial<FileLink> = {}): FileLink => ({ kind: "icon", name: "n", state, at: "t", ...over });

  it("each row is marked by the link the database has: older is a warning, a declined icon stops, a single one and a sheet with it", () => {
    const items = [packageOf("same"), packageOf("changed"), packageOf("gone"), packageOf("never"), packageOf("s-old", { sheet: true }), packageOf("s-gone", { sheet: true }), packageOf("s-fixed", { sheet: true })];
    const links = new Map([["changed", link("older")], ["gone", link("declined")], ["never", link("unlinked")], ["s-old", link("older", { kind: "sheet" })], ["s-gone", link("declined", { kind: "sheet", icons: ["Apple"], waits: true })], ["s-fixed", link("declined", { kind: "sheet", icons: ["Pear"] })]]);
    const marks = (list: ReturnType<typeof withFileLinks>) => list.flatMap((i) => [...(i.olderThanDrawing === true ? [`old ${i.id}`] : []), ...(i.iconDeclined === true ? [`declined ${i.id}`] : [])]);
    const marked = withFileLinks(items, links);
    expect(marks(marked)).toEqual(["old changed", "declined gone", "old s-old", "declined s-gone", "declined s-fixed"]);
    expect(splitByDeleted(marked, items.map((i) => i.id)).skipped.map((s) => [s.itemId, s.icons])).toEqual([["gone", []], ["s-gone", ["Apple"]], ["s-fixed", ["Pear"]]]);
    expect(marked.slice(-2).map((i) => i.declinedOnSheet?.waits)).toEqual([true, false]);
    expect(withFileLinks(items, null)).toBe(items); // on Folders, or before the database answered: nothing is said
    expect(marks(withFileLinks(marked, new Map()))).toEqual([]); // a mark does not stay
    expect(withFileLinks(marked, links)[1]).toBe(marked[1]); // nor is a row drawn again for nothing
  });

  it("a sheet's record names each drawing it was made of, its banner's icon too — in a few letters", async () => {
    const template = newTemplate(parseSheetConfig(DEFAULT_CONFIG), [], "t", "tpl");
    const artboard = { ...newArtboard(template, [], { now: "t", id: "a", placedIds: ["one", "~empty:1", "two", "one"] }), heroIconId: "hero" };
    expect(await drawingsOf(artboard, { one: OLD, two: NEW, hero: OLD, other: NEW })).toEqual({ one: mark(OLD), two: mark(NEW), hero: mark(OLD) });
    expect(await drawingsOf(artboard, { one: OLD })).toEqual({ one: mark(OLD) });
  });
});

const MADE = "2026-12-25T10:00:00.000Z";
/** The record of an icon's files, made of the OLD drawing. */
function recordOf(id: string) {
  const output = (ext: string) => ({ path: `icons/${id}/export/Nice_${id}.${ext}`, bytes: 100, hash: "sha256:x" });
  const record = newExportRecord({
    pair: { id, base: id, suffix: "", dir: `icons/${id}` }, uploadName: `Nice_${id}`,
    source: { svgPath: `icons/${id}/${id}.svg`, version: 1, approval: "approved", fingerprint: `sha256:${sha(OLD)}` },
    settings: { defaults: DEFAULT_UPLOAD_SETTINGS, overrides: {}, effective: DEFAULT_UPLOAD_SETTINGS, fingerprint: "f" },
    svgo: { enabled: true, version: "3", config: "default", beforeBytes: 10, afterBytes: 10, beforeHash: "0", afterHash: "0" }, epsEnabled: true, now: MADE });
  return { ...record, stage: "committed", status: "processed", metadata: packageOf(id).record.metadata, outputs: { svg: output("svg"), jpg: null, eps: output("eps") }, timestamps: { preparedAt: MADE, committedAt: MADE } };
}

describe("the Upload tab on Database", () => {
  let host: HTMLDivElement, ui: Root, db: StateHelper;
  const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const click = async (id: string) => { await waitUntil(() => q(id) !== null, id); await act(async () => { q(id)!.click(); }); await settle(0); };
  const asked = () => db.calls.filter((c) => c.url === "/library/packages/links").length;
  const icon = (id: string, svg: string, version = 1) => ({ id, name: id, label: id, svg, version, fingerprint: "10:1", tags: [], sourcePath: `icons/${id}/${id}.svg` });
  const filesOf = (id: string) => ({ id, kind: "icon", exportDir: `icons/${id}/export`, stem: `Nice_${id}`, svg: OLD, epsBase64: btoa("%!PS-Adobe-3.0"), sheet: null, record: recordOf(id) });
  const has = async () => Object.keys((await db.post("/library/packages/saved")).packages as object).sort();

  beforeEach(async () => {
    localStorage.clear(); resetAppStore(); resetStockPresets(); resetLostSheets(); resetFileLinks(); resetPackageNotes();
    await resetFtpCredentialsForTests();
    await saveFtpCredentials("adobe-stock", { username: "u", password: "test-only" });
    saveStockPresetState({ ...EPS_ONLY, checkedTargets: ["adobe-stock"], targetOptions: {} });
    db = startStateHelper();
    const library = db.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => (new URL(String(url), "http://localhost").pathname.startsWith("/library") ? library(String(url), init)
      : new Response(JSON.stringify({ ok: true, ftps: { ready: true }, sftp: { ready: true } })))));
    vi.stubGlobal("showDirectoryPicker", vi.fn()); // Chrome or Edge
    await db.post("/library/icons/put", { icons: [icon("star", NEW, 2), icon("moon", OLD), icon("sun", OLD)] });
    await db.post("/library/packages/put", { items: ["star", "moon", "sun"].map(filesOf) });
    setLibraryMode("database");
    host = document.createElement("div"); document.body.append(host); ui = createRoot(host);
    await act(async () => { ui.render(<HistoryProvider><StockUploadPanel active /></HistoryProvider>); });
    await waitUntil(() => q("stock-row-star") !== null, "the packages are listed");
  });
  afterEach(async () => { await act(async () => { ui.unmount(); }); host.remove(); vi.unstubAllGlobals(); await db.close(); });

  it("says it on the row and in the confirmation; the row can still be sent", async () => {
    await waitUntil(() => q("stock-old-files-star") !== null, "the row says so");
    expect(q("stock-old-files-star")!.textContent).toMatch(/Older than the icon’s drawing/);
    expect(q("stock-old-files-moon")).toBeNull();
    await click("stock-check-star"); await click("stock-check-moon"); await click("stock-upload-start");
    await waitUntil(() => q("stock-upload-confirm-dialog") !== null, "the confirmation");
    expect(q("stock-upload-old-files")?.textContent).toMatch(/1 selected row\(s\) .*older than the approved drawing .*: Nice_star/);
    expect((q("stock-upload-confirm-go") as HTMLButtonElement).disabled).toBe(false);
  });

  it("follows an icon that is saved now with one question; on Folders nothing is said", async () => {
    await waitUntil(() => q("stock-old-files-star") !== null, "the row says so");
    const before = asked();
    await db.post("/library/icons/put", { icons: [icon("moon", NEW, 2)] });
    await act(async () => { announceLibraryChanged({ saved: ["moon"], removed: [] }); });
    await waitUntil(() => q("stock-old-files-moon") !== null, "the other row says it now");
    expect(asked()).toBe(before + 1);
    await act(async () => { setLibraryMode("folder"); });
    await waitUntil(() => q("stock-old-files-star") === null && q("stock-links") === null, "nothing is said on Folders");
  });

  it("an icon whose approval is taken back takes its row along, and ✓ brings it back (2027-01-01)", async () => {
    await act(async () => { await applySvgReviewPatch({ recs: [{ id: "moon", review: "needs-review" }] }); });
    await waitUntil(() => q("stock-row-moon") === null, "its row leaves at once, nothing is asked");
    expect(await has()).toEqual(["star", "sun"]);
    await act(async () => { await applySvgReviewPatch({ recs: [{ id: "moon", review: "approved" }] }); });
    await waitUntil(() => q("stock-row-moon") !== null, "it is back");
    expect(await has()).toEqual(["moon", "star", "sun"]);
  });

  it("files left from an icon that is out: the row is marked, and no stock gets it; Remove above the list takes it out", async () => {
    await db.post("/library/icons/remove", { ids: ["moon"] });
    await db.post("/library/packages/put", { items: [filesOf("moon")] }); // as they were left before 2027-01-01
    await act(async () => { announceLibraryChanged({ saved: [], removed: ["moon"] }); });
    await waitUntil(() => q("stock-declined-icon-moon") !== null, "the row stays and says so");
    await click("stock-check-moon"); await click("stock-upload-start");
    await waitUntil(() => /nothing is sent/.test(q("stock-toast")?.textContent ?? ""), "it alone cannot be sent");
    await click("stock-check-sun"); await click("stock-upload-start");
    await waitUntil(() => q("stock-upload-skipped-deleted") !== null, "left out of the run");
    expect(q("stock-upload-skipped-deleted")!.textContent).toMatch(/1 selected row.*declined icon.*Nice_moon/);
    await click("stock-links-remove");
    await waitUntil(() => q("stock-row-moon") === null, "its row leaves at once");
    expect(await has()).toEqual(["star", "sun"]);
    expect(q("stock-row-star")).not.toBeNull();
  });

  // 2026-12-30 (user): "add filter by status - changed" — ↻ Changed only: the icon was changed after its files were saved.
  it("↻ Changed only lists the packages whose icon was changed; the selection follows; remembered; Reset filters unticks it", async () => {
    await waitUntil(() => q("stock-old-files-star") !== null, "the row says so");
    await click("stock-select-visible");
    expect(q("stock-selected-count")?.textContent).toBe("3 selected");
    await click("stock-changed-only");
    await waitUntil(() => q("stock-row-moon") === null && q("stock-row-sun") === null, "only the changed one");
    expect(q("stock-row-star")).not.toBeNull();
    expect(q("stock-selected-count")?.textContent).toBe("1 selected");
    expect(JSON.parse(localStorage.getItem("iconSplitter.stockUpload.listView.v1") ?? "{}").filter.changedOnly).toBe(true);
    await click("stock-clear-filters");
    await waitUntil(() => q("stock-row-moon") !== null, "the whole list again");
    expect((q("stock-changed-only") as HTMLInputElement).checked).toBe(false);
  });

  it("a row’s own Remove works here too, though the packages come without their pair files", async () => {
    expect((q("stock-remove-sun") as HTMLButtonElement).disabled).toBe(false);
  });
});
