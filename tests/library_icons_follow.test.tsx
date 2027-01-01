// @vitest-environment happy-dom
// library_icons_follow.test.tsx — the finished files of a single icon (made in SVG to upload) follow the icon by themselves,
// as a sheet's do (2026-12-28, docs/current/sor/library-sheets-follow.md; user: "it should also automatically update single
// artboards created in SVG to upload"). The real database code answers here (helpers/statedb.ts).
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
import { resetPackageNotes } from "../src/library/packagenotes";
import { resetAppStore } from "../src/state/appstore";
import { setLibraryMode } from "../src/state/librarymode";
import Workbench from "../src/ui/Workbench";
import { dbSettings } from "../src/upload/dbstate";
import { packageOf } from "./helpers/factoryitems";
import { settle, waitUntil } from "./helpers/quiet";
import { startStateHelper, type StateHelper } from "./helpers/statedb";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("../src/batch/store", async (importOriginal) => ({ ...await importOriginal<typeof import("../src/batch/store")>(), saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) }));

const svg = (d: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><path fill="#112233" d="${d}"/></svg>`;
const OLD = svg("M3 3h18v18H3z"), NEW = svg("M4 4h16v16H4z"), NEWER = svg("M5 5h14v14H5z"), sha = (text: string) => createHash("sha256").update(text).digest("hex");
const MADE = "2026-12-25T10:00:00.000Z", SETTINGS = { ...dbSettings(DEFAULT_UPLOAD_SETTINGS), strokePx: 3, shadowEnabled: true, badgeEnabled: true };
const idOf = (n: string) => pairId(`icons/${n}`, n, ""), META = { ...packageOf("x").record.metadata!, description: "A picture of it" };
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
const shows = (n: string, drawing: string) => async () => (await packages())[idOf(n)]?.source.fingerprint === `sha256:${sha(drawing)}`;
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
  db.calls.length = 0;
  host = document.createElement("div"); document.body.append(host); ui = createRoot(host);
});
afterEach(async () => {
  await act(async () => { ui.unmount(); });
  host.remove(); Object.assign(followTiming, TIMING); markRunning("library-import", false);
  vi.unstubAllGlobals(); await db.close();
});

describe("the finished files of a single icon follow it", () => {
  it("an icon is saved with a new drawing: its SVG and EPS are made again without a click; name, text and settings stay, another icon's files are not touched", async () => {
    const other = await recordOf("dog");
    await start("tab-stock-upload");
    await redraw("cat", NEW, 2);
    await until(shows("cat", NEW), "the files show the new drawing");
    expect((await packages())[idOf("cat")]).toMatchObject({ name: "Nice_cat", settings: settingsFingerprint(SETTINGS), metadata: { state: "accepted" }, source: { version: 2 } });
    const now = await recordOf("cat"), made = await filesOf("cat");
    expect(now.metadata).toMatchObject({ title: META.title, description: META.description, tags: META.tags });
    expect(now.settings.effective).toEqual(JSON.parse(JSON.stringify(SETTINGS)));
    expect([made.svg.includes("A picture of it"), atob(made.epsBase64).startsWith("%!PS-Adobe")]).toEqual([true, true]);
    expect([await recordOf("dog"), sent()]).toEqual([other, [idOf("cat")]]);
    await waitUntil(() => /All 2 finished files are of the current icons/.test(text("stock-links-quiet")), "the Upload tab knows it");
  }, 20_000);

  it("what became old while the app was closed is made when it opens, whatever tab is shown; the next change too", async () => {
    await db.post("/library/icons/put", { icons: [icon("cat", NEW, 2), icon("dog", NEW, 2)] });
    await start("tab-svg-builder");
    await until(async () => await shows("cat", NEW)() && await shows("dog", NEW)(), "both");
    expect(sent().map((s) => s.split(" ").sort())).toEqual([[idOf("cat"), idOf("dog")].sort()]); // one request for a group
    await redraw("dog", NEWER, 3);
    await until(shows("dog", NEWER), "the next drawing");
  }, 20_000);

  it("while it waits nothing is asked of the user: the bar has one quiet line with Stop and Go on, the row says it", async () => {
    markRunning("library-import", true);
    await start("tab-stock-upload");
    await redraw("cat", NEW, 2);
    await waitUntil(() => /1 changed icon .*made again by themselves/.test(text("stock-files-follow")), "the line");
    expect(q("stock-links")).toBeNull();
    await waitUntil(() => /made again by themselves/.test(text(`stock-old-files-${idOf("cat")}`)), "the row");
    expect(q(`stock-old-files-update-${idOf("cat")}`)).toBeNull();
    await click("stock-files-follow-stop");
    markRunning("library-import", false);
    await settle(300);
    expect([sent(), /stopped/.test(text("stock-files-follow"))]).toEqual([[], true]);
    expect(q(`stock-old-files-update-${idOf("cat")}`)).not.toBeNull(); // the user can still do this one
    await click("stock-files-follow-go");
    await until(shows("cat", NEW), "made");
  }, 20_000);

  it("a drawing that cannot be made is tried once, then the bar and the row ask, with the reason; another drawing is a new try", async () => {
    await start("tab-stock-upload");
    await redraw("cat", svg("nonsense"), 2);
    await waitUntil(() => /1 made from an older drawing/.test(text("stock-links")), "it is asked about", 8000);
    await waitUntil(() => /Older than the icon’s drawing — .+/.test(text(`stock-old-files-${idOf("cat")}`)), "the row says why");
    expect(q(`stock-old-files-update-${idOf("cat")}`)).not.toBeNull();
    await settle(300);
    expect([sent(), (await packages())[idOf("cat")].source.version]).toEqual([[], 1]);
    await redraw("cat", NEW, 3);
    await until(shows("cat", NEW), "the good drawing");
    await waitUntil(() => q("stock-links") === null, "nothing is asked any more");
  }, 20_000);

  /** Does this once, between the reading of an icon's drawing and the saving of its new files. */
  function meanwhile(act2: () => Promise<unknown>): void {
    let done = false;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (!done && String(url).endsWith("/library/icons/svg")) { done = true; await act2(); }
      return db.fetch(url, init);
    });
  }

  it("an icon that is declined while its files are being made stays away, and so do they", async () => {
    await start("tab-svg-builder");
    meanwhile(() => db.post("/library/icons/remove", { ids: [idOf("cat")], declined: [idOf("cat")] }));
    await redraw("cat", NEW, 2);
    await waitUntil(() => db.calls.some((c) => c.url === "/library/icons/svg"), "it was begun");
    await settle(800);
    expect([sent(), Object.keys(await packages())]).toEqual([[], [idOf("dog")]]);
  }, 20_000);

  it("changed once more while another one's files are made: it is not forgotten (2027-01-01)", async () => {
    followTiming.group = 1;
    await start("tab-svg-builder");
    await db.post("/library/icons/put", { icons: [icon("dog", NEW, 2)] });
    let turns = 0;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      const out = await db.fetch(url, init);
      // the first one's files are saved, the second one's drawing is read: now the first is drawn anew
      if (String(url).endsWith("/library/icons/svg") && ++turns === 2) { await db.post("/library/icons/put", { icons: [icon("cat", NEWER, 3)] }); announceLibraryChanged({ saved: [idOf("cat")], removed: [] }); }
      return out;
    });
    await redraw("cat", NEW, 2);
    await until(async () => await shows("cat", NEWER)() && await shows("dog", NEW)(), "both as they are now");
  }, 20_000);

  it("files the user saved with other settings while they were being made are not saved over", async () => {
    const own = { ...SETTINGS, strokePx: 7 }, mine = files("cat");
    const saved = { ...mine, record: { ...mine.record, source: { ...mine.record.source, version: 2, fingerprint: `sha256:${sha(NEW)}` }, settings: { ...mine.record.settings, effective: own, fingerprint: settingsFingerprint(own) } } };
    await start("tab-svg-builder");
    meanwhile(() => db.post("/library/packages/put", { items: [saved] }));
    await redraw("cat", NEW, 2);
    await waitUntil(() => db.calls.some((c) => c.url === "/library/icons/svg"), "it was begun");
    await settle(800);
    expect([sent(), (await packages())[idOf("cat")].settings]).toEqual([[], settingsFingerprint(own)]);
  }, 20_000);

  it("on Folders nothing is made", async () => {
    await start("tab-stock-upload");
    await act(async () => { setLibraryMode("folder"); });
    await settle(100);
    await redraw("cat", NEW, 2);
    await settle(400);
    expect([sent(), await shows("cat", OLD)()]).toEqual([[], true]);
  });
});
