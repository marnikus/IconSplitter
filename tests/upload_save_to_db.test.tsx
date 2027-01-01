// @vitest-environment happy-dom
// upload_save_to_db.test.tsx — SVG to upload and the library database (2026-12-25, docs/current/sor/library-save-to-db.md;
// user: "if file in DB should be also visible in SVG to Upload", "no option to save it DB without exporting. Add option
// Save to DB — it save it in EPS + SVG versions. PNG is not saving and generation on fly from DB file if required").
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { resetAppStore } from "../src/state/appstore";
import { resetFileFollow, stopFollowing } from "../src/library/filefollow";
import { resetPackageNotes } from "../src/library/packagenotes";
import { setLibraryMode } from "../src/state/librarymode";
import { ROOT_KEYS } from "../src/state/tabroot";
import { saveUploadSettings, loadUploadSettings } from "../src/upload/settingsstore";
import { clearUploadNamesInMemory, setUploadName } from "../src/upload/uploadnamestore";
import { buildUploadName } from "../src/lib/upload/uploadname";
import { resetAllRenameProgress } from "../src/upload/renameprogress";
import { META_CACHE_KEY, rememberMeta } from "../src/upload/metacache";
import { removeKey } from "../src/state/safestorage";
import { sha256HexText } from "../src/lib/upload/hash";
import type { UploadSettings } from "../src/lib/upload/settings";
import type { BinDir } from "./helpers/binfakefs";
import type { FakeDir } from "./helpers/fakefs";
import { iconsBehind, packageDb, type PackageDb } from "./helpers/packagedb";
import { settle, waitUntil } from "./helpers/quiet";
import { pickOnly } from "./helpers/multiselect";
import { LIST_VIEW_KEYS } from "../src/state/listviewstore";
import { approvedUploadRoot, SAVED_SVG, uploadPairId } from "./helpers/uploadroot";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const handles = vi.hoisted(() => new Map<string, unknown>());
vi.mock("../src/batch/store", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/batch/store")>(),
  saveHandles: vi.fn(async (k: string, v: unknown) => { handles.set(k, v); }),
  loadHandles: vi.fn(async (k: string) => handles.get(k) ?? null),
}));

const FOG = uploadPairId("architecture", "fog"), ARCH = uploadPairId("architecture", "arch");
const META = { title: "Set of assorted weather icons", description: "Providing clear weather symbols for forecast pages with fog cloud sun rain snow wind",
  tags: ["icon", "pictogram", "vector", "stroke", "line", "editable", "web", "fog", "cloud", "weather"], name: "fog" };
let names: string[], host: HTMLDivElement, ui: Root, root: BinDir, db: PackageDb;
const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const text = (id: string) => q(id)?.textContent ?? "";
const note = (id = FOG) => q(`upload-db-${id}`);
const says = (words: string, id = FOG) => waitUntil(() => note(id)?.textContent === words, `the note says “${words}”`, 8000)
  .catch((e: Error) => { throw new Error(`${e.message}, it says “${note(id)?.textContent}” · ${text(`upload-status-${id}`)} · ${text(`upload-meta-cell-${id}`)} · ${text("upload-toast")}`); });
const pair = () => root.children.get("architecture") as FakeDir;

async function click(id: string): Promise<void> {
  await waitUntil(() => q(id) !== null && (q(id) as HTMLButtonElement).disabled !== true, `${id} can be clicked`);
  await act(async () => { q(id)!.click(); });
  await settle(0);
}
const setDefaults = (patch: Partial<UploadSettings>) => { const cur = loadUploadSettings(); saveUploadSettings({ ...cur, defaults: { ...cur.defaults, expandText: false, ...patch } }); };
async function open(): Promise<void> {
  await act(async () => { ui.render(<Workbench />); });
  await click("tab-upload");
  await waitUntil(() => q(`upload-row-${FOG}`) !== null && q("upload-busy") === null, "the rows are listed");
}
async function reopen(): Promise<void> {
  await act(async () => { ui.unmount(); });
  resetPackageNotes(); resetAppStore();
  ui = createRoot(host);
  await open();
}

beforeEach(() => {
  localStorage.clear(); handles.clear(); clearUploadNamesInMemory(); resetAllRenameProgress(); resetAppStore(); resetPackageNotes(); resetFileFollow();
  stopFollowing(); // what the user saves by hand, and what the note says then; by itself: upload_saves_itself
  setLibraryMode("database");
  names = ["fog", "arch"];
  db = packageDb(iconsBehind(() => names.map((name) => ({ dir: "architecture", name, svg: SAVED_SVG }))));
  vi.stubGlobal("fetch", vi.fn(db.fetch));
  root = approvedUploadRoot();
  handles.set(ROOT_KEYS.upload, { source: root });
  (window as unknown as { showDirectoryPicker: () => Promise<BinDir> }).showDirectoryPicker = async () => root; // Chrome or Edge
  setDefaults({});
  host = document.createElement("div");
  document.body.appendChild(host);
  ui = createRoot(host);
});
afterEach(async () => {
  await act(async () => { ui.unmount(); });
  host.remove();
  delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  vi.restoreAllMocks(); vi.unstubAllGlobals();
});

describe("the database note of a row in SVG to upload", () => {
  it("not in it → saved with one click, without exporting → a changed setting or name → saved again", async () => {
    await open();
    await says("Not in DB · save"); await says("Not in DB · save", ARCH);
    await click(`upload-db-${FOG}`);
    await says("✓ In DB");
    expect(note()!.title).toContain("SVG + EPS");
    expect(note(ARCH)!.textContent).toBe("Not in DB · save");
    const saved = db.packages.get(FOG)!;
    expect(saved).toMatchObject({ kind: "icon", exportDir: "architecture/export", stem: "fog", sheet: null });
    expect(saved.svg).toContain("<svg");
    expect(atob(saved.epsBase64!)).toMatch(/^%!PS-Adobe/);
    expect(JSON.stringify(saved)).not.toMatch(/data:image|jpegBase64|\/9j\//); // no picture is stored
    // no folder and no file was made: on 🗄 Database these are the row's finished files
    expect([...pair().children.keys()].sort()).toEqual(["arch_AI.png", "arch_AI.svg", "arch_AI.svg.json", "fog_AI.png", "fog_AI.svg", "fog_AI.svg.json"]);
    expect([text(`upload-status-${FOG}`), text(`upload-status-${ARCH}`)]).toEqual([expect.stringContaining("Processed"), expect.stringContaining("Discovered")]);

    await act(async () => { setUploadName(FOG, "Fog over a hill", "fog"); });
    await says("↻ Changed · save to DB");
    await click(`upload-db-${FOG}`);
    await says("✓ In DB");
    expect(db.packages.get(FOG)!.stem).toBe("Fog_over_a_hill");
    expect(db.packages.get(FOG)!.record.outputs.svg.path).toBe("architecture/export/Fog_over_a_hill.svg");
    setDefaults({ strokePx: 3 });
    await reopen();
    await says("↻ Changed · save to DB");
  });

  it("a name with hyphens stays as it is and is not “changed” right after the save", async () => {
    names = ["fog", "old-arch"];
    await open();
    const id = uploadPairId("architecture", "old-arch");
    await says("Not in DB · save", id);
    await click(`upload-db-${id}`);
    await says("✓ In DB", id);
    expect(db.packages.get(id)!.stem).toBe("old-arch");
  });

  it("says why it was not saved, and nothing at all while the database does not answer", async () => {
    await open();
    await says("Not in DB · save");
    db.refuse = "the disk is full";
    await click(`upload-db-${FOG}`);
    await says("Not saved — the disk is full");
    expect(db.packages.size).toBe(0);
    db.refuse = null;
    await click(`upload-db-${FOG}`);
    await says("✓ In DB");
    db.down = true;
    setLibraryMode("folder"); // on 🗄 Database there would be no row at all
    await reopen();
    await settle(400);
    expect(note()).toBeNull();
    await click(`upload-check-${FOG}`);
    await click("upload-save-db");
    await waitUntil(() => /database does not answer/.test(text("upload-toast")), "a click says why nothing is saved");
  });

  it("an icon whose EPS cannot be made is not saved half", async () => {
    setDefaults({ epsConverter: "inkscape" }); // this helper has no Inkscape
    await open();
    await says("Not in DB · save");
    await click(`upload-db-${FOG}`);
    await waitUntil(() => /^Not saved — .+/.test(note()?.textContent ?? ""), "the reason is on the row");
    expect(db.packages.size).toBe(0);
  });

  it("files that came from an export are in the database too; without their EPS the row says so", async () => {
    setDefaults({ includeJpeg: false, includeEps: true });
    await open();
    await click(`upload-export-${FOG}`);
    await says("✓ In DB");
    const got = db.packages.get(FOG)!;
    db.packages.set(FOG, { ...got, epsBase64: null });
    await reopen();
    await says("↻ No EPS · save to DB");
    await click(`upload-db-${FOG}`);
    await says("✓ In DB");
    expect(db.packages.get(FOG)!.epsBase64).not.toBeNull();
  });
});

describe("🗄 Save to DB for the checked icons", () => {
  it("saves SVG + EPS even when the export makes other formats, and says how the JPG would be drawn", async () => {
    setDefaults({ includeSvg: false, includeEps: false, includeJpeg: true, jpegMegapixels: 4 });
    rememberMeta(`sha256:${await sha256HexText(SAVED_SVG)}`, { state: "accepted", meta: META });
    await open();
    await says("Not in DB · save");
    await click("upload-select-visible");
    expect(text("upload-save-db")).toBe("🗄 Save to DB (2)");
    await click("upload-save-db");
    await says("✓ In DB"); await says("✓ In DB", ARCH);
    const { record, svg, epsBase64 } = db.packages.get(FOG)!;
    expect(epsBase64).not.toBeNull();
    expect(svg).toContain(META.title); // accepted text is in the files, as an export writes it
    expect(record).toMatchObject({ status: "processed", stage: "committed", metadata: { state: "accepted", title: META.title } });
    expect(record.timestamps.committedAt).not.toBeNull();
    expect(record.outputs.jpg.path).toBe(`architecture/export/${buildUploadName(META)}.jpg`); // the text names the files (2027-01-01)
    expect(record.jpeg.width * record.jpeg.height / 1e6).toBeCloseTo(4, 1);
    await waitUntil(() => /Saved 2 icons to the database/.test(text("upload-toast")), "the result is said");
    await click("upload-save-db");
    await waitUntil(() => /already in the database/.test(text("upload-toast")), "nothing is saved twice");
  });

  it("without the JPG in the export settings no JPG is promised", async () => {
    setDefaults({ includeJpeg: false });
    await open(); await says("Not in DB · save");
    await click(`upload-db-${FOG}`); await says("✓ In DB");
    expect(db.packages.get(FOG)!.record.outputs.jpg).toBeNull();
  });

  it("works on 📁 Folders too", async () => {
    setLibraryMode("folder");
    await open(); await says("Not in DB · save");
    await click(`upload-db-${FOG}`); await says("✓ In DB");
    expect(text(`upload-status-${FOG}`)).toContain("Discovered"); // nothing was exported: the folder's own status is untouched
  });

  it("the Upload tab on Database lists what was saved, with its JPG drawn on demand", async () => {
    await open(); await says("Not in DB · save");
    await click("tab-stock-upload");
    await waitUntil(() => q("stock-upload-panel") !== null, "the Upload tab is there");
    await click("tab-upload");
    await click(`upload-db-${FOG}`); await says("✓ In DB");
    await click("tab-stock-upload");
    await waitUntil(() => q(`stock-row-${FOG}`) !== null, "listed without ↻ Rescan", 8000);
    expect(q(`stock-row-${FOG}`)!.textContent).toMatch(/JPG/);
  });
});

describe("text that only the database has", () => {
  it("comes back to the row, and a later save does not lose it", async () => {
    rememberMeta(`sha256:${await sha256HexText(SAVED_SVG)}`, { state: "accepted", meta: META });
    await open(); await says("Not in DB · save");
    await click(`upload-db-${FOG}`); await says("✓ In DB");
    removeKey(META_CACHE_KEY); // the app remembers the texts of the last 512 icons only
    await reopen();
    await waitUntil(() => /accepted/.test(text(`upload-meta-cell-${FOG}`)), "the row has its text again", 8000);
    expect(text(`upload-meta-cell-${ARCH}`)).toContain("empty");
    await says("✓ In DB");
    setDefaults({ strokePx: 3 });
    await reopen();
    await says("↻ Changed · save to DB");
    await click(`upload-db-${FOG}`); await says("✓ In DB");
    expect(db.packages.get(FOG)!.record.metadata).toMatchObject({ state: "accepted", title: META.title });
  });
});

// 2026-12-30 (user): "add filter by status - changed" — the Package filter's "Changed": the rows whose note says ↻ Changed.
describe("the Package filter's ↻ Changed", () => {
  const row = (id: string) => q(`upload-row-${id}`);
  it("lists only the rows changed since their save, with the other statuses too; the selection follows; remembered; empty says so", async () => {
    await open();
    await says("Not in DB · save");
    await click(`upload-db-${FOG}`); await says("✓ In DB");
    await act(async () => { setUploadName(FOG, "Fog over a hill", "fog"); });
    await says("↻ Changed · save to DB");
    await click("upload-select-visible");
    expect(text("upload-selected-count")).toBe("2 selected");
    await pickOnly(host, "upload-filter-status", "changed");
    await waitUntil(() => row(ARCH) === null, "only the changed row");
    expect(row(FOG)).not.toBeNull();
    expect(text("upload-selected-count")).toBe("1 selected");
    await act(async () => { (q("upload-filter-status-opt-not-exported") as HTMLInputElement).click(); }); // any of the picked ones
    await waitUntil(() => row(ARCH) !== null && row(FOG) !== null, "the row never exported comes back");
    expect(JSON.parse(localStorage.getItem(LIST_VIEW_KEYS.upload) ?? "{}").filter.status).toEqual(["not-exported", "changed"]);
    await pickOnly(host, "upload-filter-status", "changed");
    await reopen();
    await waitUntil(() => row(FOG) !== null && row(ARCH) === null, "remembered after a reload");
    await click(`upload-db-${FOG}`);
    await waitUntil(() => row(FOG) === null, "saved again: no longer changed");
    expect(text("upload-empty")).toMatch(/↻ Changed/);
  });
});
