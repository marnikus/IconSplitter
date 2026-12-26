// @vitest-environment happy-dom
// stockupload_old_files.test.tsx — finished files that are older than the icon's drawing (2026-12-26, the user's yes to "a
// warning in the Upload tab when the files are older than the drawing"). In Database mode the approved drawing is saved by
// itself, the finished SVG + EPS are not made again by themselves: the row and the confirmation say so. A warning, not a stop.
import "fake-indexeddb/auto";
import { createHash } from "node:crypto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HistoryProvider } from "../src/state/HistoryProvider";
import { resetAppStore } from "../src/state/appstore";
import { setLibraryMode } from "../src/state/librarymode";
import { announceLibraryChanged } from "../src/library/approvalsync";
import { drawingsOf } from "../src/lib/library/drawingmark";
import { withOldFiles } from "../src/lib/stockupload/oldfiles";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newArtboard } from "../src/lib/svgBuilder/artboards";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import { newExportRecord } from "../src/lib/upload/export";
import { DEFAULT_UPLOAD_SETTINGS } from "../src/lib/upload/settings";
import { resetStockPresets, saveStockPresetState } from "../src/stockupload/presetstore";
import { resetFtpCredentialsForTests, saveFtpCredentials } from "../src/stockupload/keystore";
import StockUploadPanel from "../src/stockupload/StockUploadPanel";
import { resetLostSheets } from "../src/svgBuilder/lostsheets";
import { EPS_ONLY, packageOf } from "./helpers/factoryitems";
import { packageDb, type PackageDb } from "./helpers/packagedb";
import { settle, waitUntil } from "./helpers/quiet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("../src/batch/store", async (importOriginal) => ({ ...await importOriginal<typeof import("../src/batch/store")>(), saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) }));

const OLD = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M1 1h9"/></svg>', NEW = OLD.replace("h9", "h8");
const sha = (text: string) => createHash("sha256").update(text).digest("hex"), mark = (text: string) => sha(text).slice(0, 16);

describe("which files are older than the drawing", () => {
  const icon = (id: string, fingerprint: string) => { const i = packageOf(id); return { ...i, record: { ...i.record, source: { ...i.record.source, fingerprint } } as typeof i.record }; };
  const sheet = (id: string, icons?: Record<string, string>) => { const i = packageOf(id, { sheet: true }); return { ...i, record: { ...i.record, icons } as typeof i.record }; };

  it("an icon's files are compared with its drawing in the database, a sheet's with the drawings of its icons", () => {
    const items = [icon("same", `sha256:${sha(NEW)}`), icon("changed", `sha256:${sha(OLD)}`), icon("elsewhere", `sha256:${sha(OLD)}`), icon("ancient", "10:1"),
      sheet("s-same", { same: mark(NEW) }), sheet("s-old", { same: mark(NEW), changed: mark(OLD) }), sheet("s-unknown")];
    const drawings = new Map([["same", mark(NEW)], ["changed", mark(NEW)], ["ancient", mark(NEW)]]);
    const old = (list: ReturnType<typeof withOldFiles>) => list.filter((i) => i.olderThanDrawing === true).map((i) => i.id);
    expect(old(withOldFiles(items, drawings))).toEqual(["changed", "s-old"]);
    expect(withOldFiles(items, null)).toBe(items); // on Folders, or before the database answered: nothing is said
    expect(old(withOldFiles(withOldFiles(items, drawings), new Map([["changed", mark(OLD)]])))).toEqual([]); // a mark does not stay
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
  let host: HTMLDivElement, ui: Root, db: PackageDb, inDb: Record<string, string>;
  const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const click = async (id: string) => { await waitUntil(() => q(id) !== null, id); await act(async () => { q(id)!.click(); }); await settle(0); };
  const asked = () => db.asked.filter((p) => p === "/library/icons/saved").length;

  beforeEach(async () => {
    localStorage.clear(); resetAppStore(); resetStockPresets(); resetLostSheets();
    await resetFtpCredentialsForTests();
    await saveFtpCredentials("adobe-stock", { username: "u", password: "test-only" });
    saveStockPresetState({ ...EPS_ONLY, checkedTargets: ["adobe-stock"], targetOptions: {} });
    inDb = { star: NEW, moon: OLD };
    db = packageDb((path, body) => (path !== "/library/icons/saved" ? { ftps: { ready: true }, sftp: { ready: true }, documents: {} } : { icons: Object.fromEntries(Object.entries(inDb)
      .filter(([id]) => (body as { ids?: string[] }).ids?.includes(id) ?? true).map(([id, svg]) => [id, [1, "10:1", "t", mark(svg)]])) }));
    vi.stubGlobal("fetch", vi.fn(db.fetch));
    vi.stubGlobal("showDirectoryPicker", vi.fn()); // Chrome or Edge
    for (const id of ["star", "moon"]) db.packages.set(id, { id, kind: "icon", exportDir: `icons/${id}/export`, stem: `Nice_${id}`, at: MADE, svg: OLD, epsBase64: btoa("%!PS-Adobe-3.0"), sheet: null, record: recordOf(id) });
    setLibraryMode("database");
    host = document.createElement("div"); document.body.append(host); ui = createRoot(host);
    await act(async () => { ui.render(<HistoryProvider><StockUploadPanel active /></HistoryProvider>); });
    await waitUntil(() => q("stock-row-star") !== null, "the packages are listed");
  });
  afterEach(async () => { await act(async () => { ui.unmount(); }); host.remove(); vi.unstubAllGlobals(); });

  it("says it on the row and in the confirmation; the row can still be sent", async () => {
    await waitUntil(() => q("stock-old-files-star") !== null, "the row says so");
    expect(q("stock-old-files-star")!.textContent).toMatch(/Older than the icon’s drawing/);
    expect(q("stock-old-files-moon")).toBeNull();
    await click("stock-check-star"); await click("stock-check-moon"); await click("stock-upload-start");
    await waitUntil(() => q("stock-upload-confirm-dialog") !== null, "the confirmation");
    expect(q("stock-upload-old-files")?.textContent).toMatch(/1 selected row\(s\) .*older than the approved drawing .*: Nice_star/);
    expect((q("stock-upload-confirm-go") as HTMLButtonElement).disabled).toBe(false);
  });

  it("follows an icon that is saved now, and asks for this one only", async () => {
    await waitUntil(() => q("stock-old-files-star") !== null, "the row says so");
    const before = asked();
    inDb = { ...inDb, moon: NEW };
    await act(async () => { announceLibraryChanged({ saved: ["moon"], removed: [] }); });
    await waitUntil(() => q("stock-old-files-moon") !== null, "the other row says it now");
    expect(asked()).toBe(before + 1);
    await act(async () => { setLibraryMode("folder"); });
    await waitUntil(() => q("stock-old-files-star") === null, "nothing is said on Folders");
  });
});
