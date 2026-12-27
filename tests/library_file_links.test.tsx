// @vitest-environment happy-dom
// library_file_links.test.tsx — finished files that are not of the icon as it is now (2026-12-26, src/library/filelinks.ts,
// docs/current/sor/library-file-links.md; user: "after changes … show me which single artboards in SVG to upload and in Upload
// was updated or deleted, to automatically ask me remove them now or update to a newest without losing the badges and other
// connections", "research all old work and find out if this artboard was made from current or old icons"). The real database
// code answers here (helpers/statedb.ts).
import "fake-indexeddb/auto";
import { createHash } from "node:crypto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadHandles } from "../src/batch/store";
import type { HistoryEntry } from "../src/lib/history";
import { serializePairMeta, withReview } from "../src/lib/pairmeta";
import { pairId } from "../src/lib/pairing";
import type { ReviewStatus } from "../src/lib/svgmodel";
import { announceLibraryChanged, syncReviewsToLibrary } from "../src/library/approvalsync";
import FileLinksBar from "../src/library/FileLinksBar";
import { resetFileLinks } from "../src/library/filelinks";
import { resetPackageNotes } from "../src/library/packagenotes";
import { DAMAGED_DRAWINGS } from "../src/lib/upload/damagedexports";
import { newExportRecord } from "../src/lib/upload/export";
import { DEFAULT_UPLOAD_SETTINGS, settingsFingerprint } from "../src/lib/upload/settings";
import { dbSettings } from "../src/upload/dbstate";
import { applyEntry } from "../src/state/apply";
import { resetAppStore } from "../src/state/appstore";
import { HistoryProvider } from "../src/state/HistoryProvider";
import { setLibraryMode } from "../src/state/librarymode";
import { clearScanCaches } from "../src/svgBuilder/scancache";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { packageOf } from "./helpers/factoryitems";
import { pairFile } from "./helpers/pairfile";
import { settle, waitUntil } from "./helpers/quiet";
import { startStateHelper, type StateHelper } from "./helpers/statedb";
import { svgVersion } from "./helpers/svgpair";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("../src/batch/store", async (importOriginal) => ({ ...await importOriginal<typeof import("../src/batch/store")>(), saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) }));
const pushed = vi.hoisted(() => [] as unknown[]);
vi.mock("../src/state/HistoryProvider", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/state/HistoryProvider")>();
  return { ...real, useHistoryActions: () => ({ ...real.useHistoryActions(), push: (e: unknown) => { pushed.push(e); } }) };
});

const svg = (d: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><path fill="#112233" d="${d}"/></svg>`;
const OLD = svg("M3 3h18v18H3z"), NEW = svg("M4 4h16v16H4z"), sha = (text: string) => createHash("sha256").update(text).digest("hex");
const MADE = "2026-12-25T10:00:00.000Z", SETTINGS = { ...DEFAULT_UPLOAD_SETTINGS, strokePx: 3 };
const idOf = (n: string) => pairId(`icons/${n}`, n, ""), META = { ...packageOf("x").record.metadata!, description: "A picture of it" };

function asset(n: string, version = 1) {
  return { id: idOf(n), label: `The ${n}`, base: n, suffix: "", svgPath: `icons/${n}/${n}_AI.svg`, svgName: `${n}_AI.svg`, metaPath: `icons/${n}/${n}_AI.svg.json`, fingerprint: "10:1", version, tags: [], approved: true };
}
const icon = (n: string, text = OLD, version = 1) => ({ id: idOf(n), name: n, label: `The ${n}`, svg: text, version, fingerprint: "10:1", tags: [], sourcePath: asset(n).svgPath, asset: asset(n, version) });
function files(n: string, over: { hash?: string; version?: number } = {}) {
  const id = idOf(n), record = newExportRecord({
    pair: { id, base: n, suffix: "", dir: `icons/${n}` }, workName: `${n}_AI`, uploadName: `Nice_${n}`,
    source: { svgPath: `icons/${n}/${n}_AI.svg`, version: over.version ?? 1, approval: "approved", fingerprint: `sha256:${over.hash ?? sha(OLD)}` },
    settings: { defaults: DEFAULT_UPLOAD_SETTINGS, overrides: { strokePx: 3 }, effective: SETTINGS, fingerprint: settingsFingerprint(SETTINGS) },
    svgo: { enabled: true, version: "3", config: "default", beforeBytes: 10, afterBytes: 10, beforeHash: "0", afterHash: "0" }, epsEnabled: true, now: MADE });
  return { id, kind: "icon", exportDir: `icons/${n}/export`, stem: `Nice_${n}`, svg: OLD, epsBase64: btoa("%!PS-Adobe-3.0"), sheet: null,
    record: { ...record, stage: "committed", status: "processed", metadata: META, timestamps: { preparedAt: MADE, committedAt: MADE } } };
}
const sheet = (id: string, icons?: Record<string, string>) => { const f = files("x"); return { ...f, id, kind: "sheet", stem: `Sheet_${id}`, record: { ...f.record, pair: { ...f.record.pair, id }, ...(icons === undefined ? {} : { icons }) } }; };

let db: StateHelper, host: HTMLDivElement, ui: Root, said: string[];
const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const text = (id: string) => q(id)?.textContent ?? "";
const click = async (id: string) => { await waitUntil(() => q(id) !== null, `${id} is there`); await act(async () => { q(id)!.click(); }); await settle(0); };
const put = (route: string, body: unknown) => db.post(route, body);
const packages = async () => (await db.post("/library/packages/saved")).packages as Record<string, { name: string; settings: string; metadata: { state: string }; source: { version: number; fingerprint: string } }>;
const questions = () => db.calls.filter((c) => c.url === "/library/packages/links").length;
const show = async (on = true) => { await act(async () => { ui.render(<HistoryProvider><FileLinksBar on={on} ids="stock" say={(m) => { said.push(m); }} /></HistoryProvider>); }); };
const seed = async (icons: unknown[], items: unknown[]) => { await put("/library/icons/put", { icons }); await put("/library/packages/put", { items }); };

beforeEach(() => {
  localStorage.clear(); resetAppStore(); resetFileLinks(); resetPackageNotes(); clearScanCaches(); pushed.length = 0; said = [];
  vi.mocked(loadHandles).mockImplementation(async () => null);
  db = startStateHelper();
  setLibraryMode("database");
  host = document.createElement("div"); document.body.append(host); ui = createRoot(host);
});
afterEach(async () => { await act(async () => { ui.unmount(); }); host.remove(); vi.unstubAllGlobals(); await db.close(); });

describe("the app says by itself which finished files are not of the current icons", () => {
  it("all current: one quiet line; an icon that changes is told of at once, and Update makes its files from the new drawing", async () => {
    await seed([icon("cat"), icon("dog")], [files("cat"), files("dog")]);
    await show();
    await waitUntil(() => /All 2 finished files are of the current icons/.test(text("stock-links-quiet")), "the quiet line");
    await put("/library/icons/put", { icons: [icon("cat", NEW, 2)] });
    await act(async () => { announceLibraryChanged({ saved: [idOf("cat")], removed: [] }); });
    await waitUntil(() => /1 made from an older drawing/.test(text("stock-links")), "it is told of");
    expect(q("stock-links-remove")).toBeNull(); // nothing of a declined icon
    await click("stock-links-update");
    await waitUntil(() => /All 2 finished files/.test(text("stock-links-quiet")), "up to date", 10_000);
    const now = (await packages())[idOf("cat")];
    expect(now).toMatchObject({ name: "Nice_cat", settings: settingsFingerprint(dbSettings(SETTINGS)), metadata: { state: "accepted" }, source: { version: 2, fingerprint: `sha256:${sha(NEW)}` } });
    const { records } = await db.post("/library/packages/records", { ids: [idOf("cat")] }) as { records: Record<string, { metadata: object; pair: object }> };
    expect(records[idOf("cat")].metadata).toMatchObject({ title: META.title, description: META.description, tags: META.tags });
    expect((await db.post("/library/packages/files", { id: idOf("cat") })).files).toMatchObject({ svg: expect.stringContaining("<svg"), epsBase64: expect.any(String) });
    expect(said.at(-1)).toMatch(/Updated 1 finished file/);
  }, 20_000);

  it("the files keep every setting they were made with: the shadow, the badge and the size guide too", async () => {
    const effective = { ...dbSettings(SETTINGS), shadowEnabled: true, badgeEnabled: true, sizeGuideEnabled: true }, made = files("cat");
    await seed([icon("cat", NEW, 2)], [{ ...made, record: { ...made.record, settings: { ...made.record.settings, effective, fingerprint: settingsFingerprint(effective) } } }]);
    await show();
    await click("stock-links-update");
    await waitUntil(() => q("stock-links-quiet") !== null, "made again", 10_000);
    expect((await packages())[idOf("cat")]).toMatchObject({ settings: settingsFingerprint(effective), source: { version: 2 } });
    const { records } = await db.post("/library/packages/records", { ids: [idOf("cat")] }) as { records: Record<string, { settings: { effective: object } }> };
    expect(records[idOf("cat")].settings.effective).toEqual(JSON.parse(JSON.stringify(effective)));
  }, 20_000);

  it("“needs review” keeps the files and asks; Remove takes them out, one Undo brings them back", async () => {
    await seed([icon("cat"), icon("dog")], [files("cat"), files("dog")]);
    await show();
    await waitUntil(() => q("stock-links-quiet") !== null, "nothing yet");
    await act(async () => { await syncReviewsToLibrary([{ id: idOf("cat"), review: "needs-review" }]); });
    await waitUntil(() => /1 of an icon you declined/.test(text("stock-links")), "it asks");
    expect(Object.keys(await packages()).sort()).toEqual([idOf("cat"), idOf("dog")].sort());
    await click("stock-links-remove");
    await waitUntil(() => /All 1 finished file/.test(text("stock-links-quiet")), "gone");
    expect(Object.keys(await packages())).toEqual([idOf("dog")]);
    const entry = JSON.parse(JSON.stringify(pushed[0])) as HistoryEntry;
    await act(async () => { expect(await applyEntry(entry, entry.before)).toBe(true); });
    expect(Object.keys(await packages()).sort()).toEqual([idOf("cat"), idOf("dog")].sort());
    await waitUntil(() => /1 of an icon you declined/.test(text("stock-links")), "it asks again");
    await act(async () => { expect(await applyEntry(entry, entry.after)).toBe(true); });
    expect(Object.keys(await packages())).toEqual([idOf("dog")]);
    expect(await applyEntry(entry, { removed: "x" })).toBe(false);
  });

  it("a decline takes the icon's own files out at once, wherever it was made; approved again they are back (2026-12-28)", async () => {
    await seed([icon("cat"), icon("dog")], [files("cat"), files("dog")]);
    await show();
    await act(async () => { await syncReviewsToLibrary([{ id: idOf("cat"), review: "declined" }]); });
    expect(Object.keys(await packages())).toEqual([idOf("dog")]);
    await waitUntil(() => /All 1 finished file/.test(text("stock-links-quiet")), "nothing is asked");
    await act(async () => { await syncReviewsToLibrary([{ id: idOf("cat"), review: "approved", noFile: true }]); });
    expect(Object.keys(await packages()).sort()).toEqual([idOf("cat"), idOf("dog")].sort());
  });

  it("“Not now” leaves one line until something new comes, also after a restart; Show opens it again", async () => {
    await seed([icon("cat", NEW, 2), icon("dog")], [files("cat"), files("dog")]);
    await show();
    await click("stock-links-later");
    expect(q("stock-links")).toBeNull();
    expect(text("stock-links-quiet")).toMatch(/1 finished file is not of the current icon/);
    await act(async () => { ui.unmount(); }); resetFileLinks(); ui = createRoot(host);
    await show();
    await waitUntil(() => q("stock-links-quiet") !== null, "still quiet");
    await put("/library/icons/put", { icons: [icon("dog", NEW, 2)] });
    await act(async () => { announceLibraryChanged({ saved: [idOf("dog")], removed: [] }); });
    await waitUntil(() => /2 made from an older drawing/.test(text("stock-links")), "something new");
    await click("stock-links-later");
    await click("stock-links-again");
    expect(q("stock-links")).not.toBeNull();
  });

  it("the list names each one with its reason, and one can be updated or removed alone", async () => {
    await seed([icon("cat", NEW, 2), icon("dog", NEW, 4), icon("cow")], [files("cat"), files("dog"), files("cow")]);
    await put("/library/icons/remove", { ids: [idOf("cow")] });
    await show();
    await click("stock-links-show");
    expect(text(`file-link-${idOf("cat")}`)).toMatch(/Nice_cat.*version 1.*now.*version 2/i);
    expect(text(`file-link-${idOf("cow")}`)).toMatch(/Nice_cow.*declined/i);
    expect(q(`file-link-update-${idOf("cow")}`)).toBeNull();
    await click(`file-link-update-${idOf("dog")}`);
    await waitUntil(() => q(`file-link-${idOf("dog")}`) === null, "one is done", 10_000);
    await click(`file-link-remove-${idOf("cat")}`);
    await waitUntil(() => q(`file-link-${idOf("cat")}`) === null, "one is gone");
    expect(Object.keys(await packages()).sort()).toEqual([idOf("cow"), idOf("dog")].sort());
  }, 20_000);

  it("files that lost parts of the drawing can be made again, though the drawing is the same", async () => {
    const lost = [...DAMAGED_DRAWINGS][0];
    await seed([icon("cat")], [files("cat", { hash: `${lost}${"0".repeat(48)}` })]);
    await show();
    await waitUntil(() => /1 with parts of the drawing missing/.test(text("stock-links")), "it is told of");
    await click("stock-links-update");
    await waitUntil(() => q("stock-links-quiet") !== null, "made again", 10_000);
    expect((await packages())[idOf("cat")].source.fingerprint).toBe(`sha256:${sha(OLD)}`);
  }, 20_000);

  it("a sheet is made again in the SVG builder: it is named, never updated here; one from before is only said", async () => {
    await seed([icon("cat", NEW, 2)], [sheet("art-1", { [idOf("cat")]: sha(OLD).slice(0, 16) }), sheet("art-2")]);
    await show();
    await waitUntil(() => /1 sheet with a changed icon/.test(text("stock-links")), "the sheet");
    expect(q("stock-links-update")).toBeNull();
    await click("stock-links-show");
    expect(text("file-link-art-1")).toMatch(/Sheet_art-1.*The cat.*SVG builder/);
    expect(q("file-link-update-art-1")).toBeNull();
    expect(text("file-link-art-2")).toMatch(/cannot be checked/);
  });

  it("on Folders, and in a tab that is not shown, nothing is asked", async () => {
    await seed([icon("cat", NEW, 2)], [files("cat")]);
    await show(false);
    await settle(50);
    expect(questions()).toBe(0);
    setLibraryMode("folder");
    await show();
    await settle(50);
    expect([questions(), host.textContent]).toEqual([0, ""]);
  });

  it("a refused update leaves the files as they were and says why", async () => {
    await seed([icon("cat", svg("nonsense"), 2)], [files("cat")]);
    await show();
    await click("stock-links-update");
    await waitUntil(() => said.length > 0, "the reason", 10_000);
    expect(said.at(-1)).toMatch(/1 .*not/);
    expect((await packages())[idOf("cat")].source.version).toBe(1);
  }, 20_000);
});

describe("old work whose icon the database never had", () => {
  function folder(names: Array<[string, ReviewStatus]>): FakeDir {
    const root = new FakeDir("lib"), icons = new FakeDir("icons");
    root.children.set("icons", icons);
    for (const [n, review] of names) {
      const dir = new FakeDir(n), rel = `icons/${n}`;
      const meta = serializePairMeta(withReview(pairFile(rel, `${n}_AI.png`, { versions: [svgVersion(`${rel}/${n}_AI.svg`, { version: 1, review })] }), review));
      icons.children.set(n, dir);
      dir.children.set(`${n}_AI.png`, new FakeFile(`${n}_AI.png`, 20, 3100, "ai"));
      dir.children.set(`${n}_AI.svg`, new FakeFile(`${n}_AI.svg`, OLD.length, 3400, OLD));
      dir.children.set(`${n}_AI.svg.json`, new FakeFile(`${n}_AI.svg.json`, meta.length, 3500, meta));
    }
    return root;
  }

  it("is looked for in the open folder by itself: an approved icon is saved and linked, a declined one is known as declined, the rest can be removed", async () => {
    await seed([], [files("cat"), files("dog"), files("owl")]);
    const root = folder([["cat", "approved"], ["dog", "declined"]]);
    vi.mocked(loadHandles).mockImplementation(async (key: string) => (key === "__svg__" ? { source: root as never } : null));
    await show();
    await waitUntil(() => /1 of an icon you declined/.test(text("stock-links")) && /1 whose icon the database does not have/.test(text("stock-links")), "looked for", 8000);
    expect(((await db.post("/library/icons/saved")).icons as object)).toHaveProperty(idOf("cat"));
    expect(said.join(" ")).toMatch(/1 .*found in the folder/);
    const asked = questions();
    await settle(300);
    expect(questions()).toBe(asked); // not looked for again and again
    await click("stock-links-show");
    expect(text(`file-link-${idOf("owl")}`)).toMatch(/not in the database.*not found/i);
    await click(`file-link-remove-${idOf("owl")}`);
    await waitUntil(() => q(`file-link-${idOf("owl")}`) === null, "gone");
  }, 15_000);
});

describe("SVG to upload", () => {
  it("shows the same bar above its list", async () => {
    vi.stubGlobal("showDirectoryPicker", vi.fn()); // Chrome or Edge
    const { default: UploadPanel } = await import("../src/upload/UploadPanel");
    await seed([icon("cat", NEW, 2)], [files("cat")]);
    await act(async () => { ui.render(<HistoryProvider><UploadPanel active /></HistoryProvider>); });
    await waitUntil(() => /1 made from an older drawing/.test(text("upload-links")), "the bar is there", 8000);
    expect(q("upload-links-update")?.textContent).toMatch(/Update 1 to the newest/);
  }, 15_000);
});
