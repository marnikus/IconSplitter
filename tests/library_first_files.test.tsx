// @vitest-environment happy-dom
// library_first_files.test.tsx — an approved icon has finished files, made and saved by themselves (2027-01-01,
// docs/current/sor/library-sheets-follow.md; user: "if this icon is approved then it should save itself. If not it should
// remove itself. Why is it some in-between?"). The real database code answers here (helpers/statedb.ts).
import "fake-indexeddb/auto";
import { createHash } from "node:crypto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pairId } from "../src/lib/pairing";
import { markRunning } from "../src/lib/runbusy";
import { newExportRecord } from "../src/lib/upload/export";
import { DEFAULT_UPLOAD_SETTINGS, settingsFingerprint } from "../src/lib/upload/settings";
import { announceLibraryChanged } from "../src/library/approvalsync";
import { followTiming } from "../src/library/filefollower";
import { resetFileFollow } from "../src/library/filefollow";
import { resetFileLinks } from "../src/library/filelinks";
import { packagesRemoved, resetPackageNotes } from "../src/library/packagenotes";
import { resetAppStore } from "../src/state/appstore";
import { setLibraryMode } from "../src/state/librarymode";
import Workbench from "../src/ui/Workbench";
import { dbSettings } from "../src/upload/dbstate";
import { rememberMeta } from "../src/upload/metacache";
import { loadUploadSettings, saveUploadSettings } from "../src/upload/settingsstore";
import { packageOf } from "./helpers/factoryitems";
import { settle, waitUntil } from "./helpers/quiet";
import { startStateHelper, type StateHelper } from "./helpers/statedb";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("../src/batch/store", async (importOriginal) => ({ ...await importOriginal<typeof import("../src/batch/store")>(), saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) }));

const svg = (d: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><path fill="#112233" d="${d}"/></svg>`;
const OLD = svg("M3 3h18v18H3z"), NEW = svg("M4 4h16v16H4z"), sha = (text: string) => createHash("sha256").update(text).digest("hex");
const MADE = "2026-12-25T10:00:00.000Z", SETTINGS = { ...dbSettings(DEFAULT_UPLOAD_SETTINGS), strokePx: 3, shadowEnabled: true, badgeEnabled: true };
const idOf = (n: string) => pairId(`icons/${n}`, n, ""), META = { ...packageOf("x").record.metadata!, description: "A picture of it", usage: { input: 1, output: 1, total: 2 } };
/** Text the policy accepts, as SVG to upload remembers it. */
const WRITTEN = { title: "Set of assorted weather icons", description: "Providing clear weather symbols for forecast pages with fog cloud sun rain snow wind",
  tags: ["icon", "pictogram", "vector", "stroke", "line", "editable", "web", "fog", "cloud", "weather"], name: "fox" };
const icon = (n: string, text = OLD, version = 1) => {
  const svgPath = `icons/${n}/${n}.svg`, asset = { id: idOf(n), label: `The ${n}`, base: n, suffix: "", svgPath, svgName: `${n}.svg`, metaPath: `${svgPath}.json`, category: "food", style: "base", fingerprint: `10:${version}`, version, tags: [], approved: true };
  return { id: idOf(n), name: n, label: asset.label, style: "base", category: "food", svg: text, version, fingerprint: asset.fingerprint, tags: [], sourcePath: svgPath, asset };
};
const output = (n: string, ext: string) => ({ path: `icons/${n}/export/Nice_${n}.${ext}`, bytes: 100, hash: "sha256:x" });
function files(n: string) {
  const id = idOf(n), record = newExportRecord({
    pair: { id, base: n, suffix: "", dir: `icons/${n}` }, workName: n, uploadName: `Nice_${n}`,
    source: { svgPath: `icons/${n}/${n}.svg`, version: 1, approval: "approved", fingerprint: `sha256:${sha(OLD)}` },
    settings: { defaults: DEFAULT_UPLOAD_SETTINGS, overrides: { strokePx: 3 }, effective: SETTINGS, fingerprint: settingsFingerprint(SETTINGS) },
    svgo: { enabled: true, version: "3", config: "default", beforeBytes: 10, afterBytes: 10, beforeHash: "0", afterHash: "0" }, epsEnabled: true, now: MADE });
  return { id, kind: "icon", exportDir: `icons/${n}/export`, stem: `Nice_${n}`, svg: OLD, epsBase64: btoa("%!PS-Adobe-3.0"), sheet: null,
    record: { ...record, stage: "committed", status: "processed", metadata: META, outputs: { svg: output(n, "svg"), jpg: null, eps: output(n, "eps") }, timestamps: { preparedAt: MADE, committedAt: MADE } } };
}

let db: StateHelper, host: HTMLDivElement, ui: Root;
const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const text = (id: string) => q(id)?.textContent ?? "";
const click = async (id: string) => { await waitUntil(() => q(id) !== null && (q(id) as HTMLButtonElement).disabled !== true, `${id} can be clicked`); await act(async () => { q(id)!.click(); }); await settle(0); };
type Saved = { name: string; settings: string; metadata: { state: string }; source: { version: number; fingerprint: string } };
const packages = async () => (await db.post("/library/packages/saved")).packages as Record<string, Saved>;
const recordOf = async (n: string) => ((await db.post("/library/packages/records", { ids: [idOf(n)] })).records as Record<string, { metadata: object; settings: { effective: object } }>)[idOf(n)];
const filesOf = async (n: string) => (await db.post("/library/packages/files", { id: idOf(n) })).files as { svg: string; epsBase64: string };
const sent = () => db.calls.filter((c) => c.url === "/library/packages/put").map((c) => (c.body.items as Array<{ id: string }>).map((i) => i.id).join(" "));
const redraw = async (n: string, drawing: string, version: number) => { await db.post("/library/icons/put", { icons: [icon(n, drawing, version)] }); await act(async () => { announceLibraryChanged({ saved: [idOf(n)], removed: [] }); }); };
async function until(ask: () => Promise<boolean>, what: string, ms = 8000): Promise<void> {
  for (const end = Date.now() + ms; !(await ask());) { if (Date.now() > end) throw new Error(`never: ${what} · sent ${JSON.stringify(sent())}`); await settle(60); }
}
async function start(tab: string): Promise<void> {
  await act(async () => { ui.render(<Workbench />); });
  await click(tab);
}

const TIMING = { ...followTiming };
beforeEach(async () => {
  localStorage.clear(); resetAppStore(); resetPackageNotes(); resetFileLinks(); resetFileFollow();
  Object.assign(followTiming, { gatherMs: 20, restMs: 0, lookMs: 20, againMs: 200 });
  db = startStateHelper();
  vi.stubGlobal("showDirectoryPicker", vi.fn()); // Chrome or Edge
  setLibraryMode("database");
  await db.post("/library/icons/put", { icons: [icon("cat"), icon("dog")] });
  await db.post("/library/packages/put", { items: [files("cat"), files("dog")] });
  const own = { strokePx: 3, shadowEnabled: true, badgeEnabled: true }; // as their files were made: another look would be saved by itself (upload_saves_itself)
  saveUploadSettings({ ...loadUploadSettings(), overrides: { [idOf("cat")]: own, [idOf("dog")]: own } });
  db.calls.length = 0;
  host = document.createElement("div"); document.body.append(host); ui = createRoot(host);
});
afterEach(async () => {
  await act(async () => { ui.unmount(); });
  host.remove(); Object.assign(followTiming, TIMING); markRunning("library-import", false);
  vi.unstubAllGlobals(); await db.close();
});

/** The export record an icon came with from its folder: no finished files, but its text and its name. */
const came = (n: string) => ({ ...icon(n), exportRecord: files(n).record });
const approve = async (...icons: object[]) => { await db.post("/library/icons/put", { icons }); await act(async () => { announceLibraryChanged({ saved: icons.map((i) => (i as { id: string }).id), removed: [] }); }); };
const has = (...names: string[]) => async () => { const there = await packages(); return names.every((n) => there[idOf(n)] !== undefined); };
const note = (n: string) => text(`upload-db-${idOf(n)}`);

describe("an approved icon is never without its finished files", () => {
  it("approved now: SVG and EPS are made with the settings of SVG to upload and saved; its row says In DB, no click was needed", async () => {
    const own = loadUploadSettings();
    saveUploadSettings({ ...own, defaults: { ...own.defaults, strokePx: 7 } });
    await start("tab-upload");
    await approve(icon("owl"));
    await until(has("owl"), "its files");
    const made = await filesOf("owl"), record = await recordOf("owl");
    expect([made.svg.includes("<svg"), atob(made.epsBase64).startsWith("%!PS-Adobe")]).toEqual([true, true]);
    expect([(record.settings.effective as { strokePx: number }).strokePx, record.metadata]).toEqual([7, null]);
    await waitUntil(() => note("owl") === "✓ In DB", "the row", 10_000).catch((e: Error) => { throw new Error(`${e.message}: “${note("owl")}”`); });
    expect(sent()).toEqual([idOf("owl")]); // the files of the others stay as they are
  }, 20_000);

  it("the ones that never had any are made when the app opens, whatever tab is shown, together", async () => {
    await db.post("/library/icons/put", { icons: [icon("owl"), icon("fox"), icon("elk")] });
    await start("tab-svg-builder");
    await until(has("owl", "fox", "elk"), "all three");
    expect(sent().map((s) => s.split(" ").sort())).toEqual([[idOf("owl"), idOf("fox"), idOf("elk")].sort()]);
  }, 20_000);

  it("the text and the name it came with are kept, and the text is in the files; what the app remembers for this drawing goes first", async () => {
    rememberMeta(`sha256:${sha(NEW)}`, { state: "accepted", meta: WRITTEN });
    await db.post("/library/icons/put", { icons: [came("owl"), { ...came("fox"), svg: NEW }] });
    await start("tab-svg-builder");
    await until(has("owl", "fox"), "both");
    expect((await packages())[idOf("owl")]).toMatchObject({ name: "Nice_owl", metadata: { state: "accepted" } });
    expect((await recordOf("owl")).metadata).toMatchObject({ title: META.title, description: META.description, tags: META.tags });
    expect((await filesOf("owl")).svg).toContain("A picture of it");
    expect((await recordOf("fox")).metadata).toMatchObject({ state: "accepted", title: WRITTEN.title, description: WRITTEN.description });
  }, 20_000);

  it("while it waits the row says so and there is nothing to press; Stop and Go on", async () => {
    markRunning("library-import", true);
    await start("tab-upload");
    await approve(icon("owl"));
    await waitUntil(() => note("owl") === "↻ Saving by itself", "the row", 8000).catch((e: Error) => { throw new Error(`${e.message}: “${note("owl")}”`); });
    expect([q(`upload-db-${idOf("owl")}`)!.tagName, q("upload-links")]).toEqual(["SMALL", null]);
    expect(text("upload-files-follow")).toMatch(/^↻ 1 approved icon without files — its files are made and saved by themselves/);
    await click("upload-files-follow-stop");
    markRunning("library-import", false);
    await settle(300);
    expect([sent(), note("owl")]).toEqual([[], "Not in DB · save"]); // stopped by the user: now it is theirs to press
    expect(text("upload-files-follow")).toMatch(/^⏸ 1 approved icon without files — stopped/);
    await click("upload-files-follow-go");
    await until(has("owl"), "made");
  }, 20_000);

  it("files of a changed icon go before the first files of many approved ones; the newest approval before older ones", async () => {
    followTiming.group = 2;
    markRunning("library-import", true);
    for (const n of ["a1", "a2", "a3"]) { await db.post("/library/icons/put", { icons: [icon(n)] }); await new Promise((r) => { setTimeout(r, 15); }); } // saved one after another
    await start("tab-svg-builder");
    await redraw("dog", NEW, 2);
    await settle(100);
    markRunning("library-import", false);
    await until(has("a1", "a2", "a3"), "all");
    expect(sent().map((s) => s.split(" ").sort())).toEqual([[idOf("dog")], [idOf("a2"), idOf("a3")].sort(), [idOf("a1")]]);
  }, 20_000);

  it("declined while its first files are being made: nothing is saved", async () => {
    await start("tab-svg-builder");
    let done = false;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (!done && String(url).endsWith("/library/icons/svg")) { done = true; await db.post("/library/icons/remove", { ids: [idOf("owl")], declined: [idOf("owl")] }); }
      return db.fetch(url, init);
    });
    await approve(icon("owl"));
    await waitUntil(() => done, "it was begun");
    await settle(600);
    expect([sent(), Object.keys(await packages()).sort()]).toEqual([[], [idOf("cat"), idOf("dog")].sort()]);
  }, 20_000);

  it("a drawing no file can be made of is tried once; the bar says which one and why, and it can be tried again by hand", async () => {
    await start("tab-upload");
    await approve(icon("owl", svg("nonsense")));
    await waitUntil(() => /1 approved icon without finished files/.test(text("upload-links")), "the bar", 8000);
    expect([text("upload-links-update"), text("upload-links").includes("No SVG and EPS could be made of: 1 approved icon")]).toEqual(["↻ Make the files of 1", true]);
    await waitUntil(() => /^Not saved — .+/.test(note("owl")), "the row says why too", 8000).catch((e: Error) => { throw new Error(`${e.message}: “${note("owl")}”`); });
    await click("upload-links-show");
    expect(text(`file-link-${idOf("owl")}`)).toMatch(/The owl.*approved, but it has no finished files yet \(its files could not be made: .+\)/);
    expect([q(`file-link-remove-${idOf("owl")}`), text(`file-link-update-${idOf("owl")}`)]).toEqual([null, "↻ Make"]);
    await settle(300);
    expect(sent()).toEqual([]);
    await approve(icon("owl", NEW, 2)); // drawn anew: a new try
    await until(has("owl"), "the good drawing");
  }, 20_000);

  it("finished files taken out of an icon that stays approved are made anew", async () => {
    await start("tab-svg-builder");
    await settle(100);
    await db.post("/library/packages/put", { remove: [idOf("cat")] });
    const now = loadUploadSettings();
    saveUploadSettings({ ...now, overrides: { [idOf("dog")]: now.overrides[idOf("dog")] } }); // no page here can measure a shadow
    await act(async () => { packagesRemoved([idOf("cat")]); });
    await until(has("cat"), "they are there again");
  }, 20_000);

  it("on Folders nothing is made", async () => {
    setLibraryMode("folder");
    await start("tab-upload");
    await approve(icon("owl"));
    await settle(400);
    expect(sent()).toEqual([]);
  });
});
