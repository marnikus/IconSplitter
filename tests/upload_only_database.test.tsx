// @vitest-environment happy-dom
// upload_only_database.test.tsx — SVG to upload on 🗄 Database (2026-12-26, docs/current/sor/upload-only-database.md;
// user: "if database selected than it not mix anymore folder and Database images and take and process only icons from
// database only"; since 2026-12-28 without a tick: the top bar's switch alone decides). The folder holds fog and arch; the database holds fog and cat, whose file is in no folder.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { announceLibraryChanged } from "../src/library/approvalsync";
import { drawingReader } from "../src/library/iconroot";
import { resetPackageNotes } from "../src/library/packagenotes";
import { resetAppStore } from "../src/state/appstore";
import { setLibraryMode } from "../src/state/librarymode";
import { ROOT_KEYS } from "../src/state/tabroot";
import { sha256HexText } from "../src/lib/upload/hash";
import { MANDATORY_TAGS } from "../src/lib/upload/meta";
import { rememberMeta } from "../src/upload/metacache";
import { loadUploadSettings, saveUploadSettings } from "../src/upload/settingsstore";
import { clearUploadNamesInMemory, setUploadName } from "../src/upload/uploadnamestore";
import { resetAllRenameProgress } from "../src/upload/renameprogress";
import type { BinDir } from "./helpers/binfakefs";
import type { FakeDir } from "./helpers/fakefs";
import { iconsBehind, packageDb, type PackageDb } from "./helpers/packagedb";
import { settle, waitUntil } from "./helpers/quiet";
import { approvedUploadRoot, uploadPairId } from "./helpers/uploadroot";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const handles = vi.hoisted(() => new Map<string, unknown>());
vi.mock("../src/batch/store", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/batch/store")>(),
  saveHandles: vi.fn(async (k: string, v: unknown) => { handles.set(k, v); }),
  loadHandles: vi.fn(async (k: string) => handles.get(k) ?? null),
}));

const idOf = (name: string) => uploadPairId("architecture", name);
const FOG = idOf("fog"), ARCH = idOf("arch"), CAT = idOf("cat"), OWL = idOf("owl");
const drawing = (name: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><title>${name}</title><path d="M2 2h20v20H2z"/></svg>`;

let icons: Map<string, string>, host: HTMLDivElement, ui: Root, root: BinDir, db: PackageDb;
const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const text = (id: string) => q(id)?.textContent ?? "";
const listed = () => [FOG, ARCH, CAT, OWL].filter((id) => q(`upload-row-${id}`) !== null);
const lists = (ids: string[]) => waitUntil(() => JSON.stringify(listed()) === JSON.stringify(ids) && q("upload-busy") === null, `the list is ${ids.length} rows`, 8000)
  .catch((e: Error) => { throw new Error(`${e.message}; it has ${JSON.stringify(listed())} · ${text("upload-audit")} · ${text("upload-toast")}`); });
const inFolder = () => [...(root.children.get("architecture") as FakeDir).children.keys()].sort();
const FILES = ["arch_AI.png", "arch_AI.svg", "arch_AI.svg.json", "fog_AI.png", "fog_AI.svg", "fog_AI.svg.json"];

async function click(id: string): Promise<void> {
  await waitUntil(() => q(id) !== null && (q(id) as HTMLButtonElement).disabled !== true, `${id} can be clicked`);
  await act(async () => { q(id)!.click(); });
  await settle(0);
}
async function open(): Promise<void> {
  await act(async () => { ui.render(<Workbench />); });
  await click("tab-upload");
}
async function reopen(): Promise<void> {
  await act(async () => { ui.unmount(); });
  resetPackageNotes(); resetAppStore();
  ui = createRoot(host);
  await open();
}

beforeEach(() => {
  localStorage.clear(); handles.clear(); clearUploadNamesInMemory(); resetAllRenameProgress(); resetAppStore(); resetPackageNotes();
  icons = new Map([["fog", drawing("fog")], ["cat", drawing("cat")]]);
  db = packageDb(iconsBehind(() => [...icons].map(([name, svg]) => ({ dir: "architecture", name, svg })), (gone) => { for (const { name } of gone) icons.delete(name); }));
  vi.stubGlobal("fetch", vi.fn(db.fetch));
  root = approvedUploadRoot();
  handles.set(ROOT_KEYS.upload, { source: root });
  (window as unknown as { showDirectoryPicker: () => Promise<BinDir> }).showDirectoryPicker = async () => root;
  const cur = loadUploadSettings();
  saveUploadSettings({ ...cur, defaults: { ...cur.defaults, expandText: false } });
  setLibraryMode("database");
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

describe("SVG to upload on 🗄 Database", () => {
  it("lists the database's icons and no others; on 📁 Folders the folder's", async () => {
    setLibraryMode("folder");
    await open();
    await lists([FOG, ARCH]);
    await act(async () => { setLibraryMode("database"); });
    await lists([FOG, CAT]);
    expect(text("upload-audit")).toBe("2 icons from the database");
    for (const id of ["upload-only-db", "upload-folder-path", "upload-open-folder"]) expect([id, q(id)]).toEqual([id, null]);
    expect(text("upload-database-row")).toContain("library.sqlite");
    await waitUntil(() => q(`upload-prev-${CAT}`)?.shadowRoot?.querySelector("path") != null, "its drawing is shown");
    expect(db.asked).toContain("/library/icons/svg");
    await act(async () => { setLibraryMode("folder"); });
    await lists([FOG, ARCH]);
    expect(q("upload-open-folder")).not.toBeNull();
  });

  it("each row names its group, never a folder or an export path; the Group filter is there only on 🗄 Database (2026-12-30)", async () => {
    await open();
    await lists([FOG, CAT]);
    await waitUntil(() => text(`upload-group-${CAT}`) === "Ungrouped", "the group");
    expect([q(`upload-target-${CAT}`), text(`upload-export-path-${CAT}`).includes("export →")]).toEqual([null, false]);
    expect(host.textContent).not.toContain("architecture/");
    expect(q("upload-filter-group")).not.toBeNull();
    expect((q("upload-search") as HTMLInputElement).placeholder).toContain("group");
    await act(async () => { setLibraryMode("folder"); });
    await lists([FOG, ARCH]);
    expect([q("upload-filter-group"), q(`upload-group-${FOG}`)]).toEqual([null, null]);
    expect(text(`upload-export-path-${FOG}`)).toContain("export →");
  });

  // 2026-12-28, seen on the user's 4,606 icons: "4606 icons from the database", and not one row
  it("news that come while the rows are still being made do not leave the list empty", async () => {
    let answer: () => void = () => undefined, held = false;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (!held && url.endsWith("/library/icons/svg")) { held = true; await new Promise<void>((ok) => { answer = ok; }); }
      return db.fetch(url, init);
    }));
    const askedLists = () => db.asked.filter((path) => path === "/library/icons/list").length;
    await open();
    await waitUntil(() => held, "the rows wait for a drawing", 8000);
    const before = askedLists();
    await act(async () => { announceLibraryChanged("all"); });
    await waitUntil(() => askedLists() > before, "the list is asked for once more");
    await settle(80);
    await act(async () => { answer(); });
    await lists([FOG, CAT]);
  }, 20_000);

  it("needs no folder at all", async () => {
    handles.clear();
    await open();
    await lists([FOG, CAT]);
    await reopen();
    await lists([FOG, CAT]);
  });

  it("an export makes the finished files in the database: the folder gets nothing, the row says so at once and after a restart", async () => {
    await open();
    await lists([FOG, CAT]);
    await click(`upload-export-${CAT}`);
    await waitUntil(() => text(`upload-db-${CAT}`) === "✓ In DB", "it is in the database", 8000);
    expect(db.packages.get(CAT)).toMatchObject({ kind: "icon", exportDir: "architecture/export", stem: "cat" });
    expect(db.packages.get(CAT)!.svg).toContain("<svg");
    expect(text(`upload-status-${CAT}`)).toContain("Processed");
    expect([inFolder(), db.packages.size]).toEqual([FILES, 1]);
    await reopen();
    await lists([FOG, CAT]);
    expect(text(`upload-status-${CAT}`)).toContain("Processed");
    // a new name renames no file: it is saved into the database by itself (2027-01-01, upload_saves_itself), or at once by an export
    await act(async () => { setUploadName(CAT, "A sleeping cat", "cat"); });
    await waitUntil(() => text(`upload-db-${CAT}`) === "↻ Saving by itself", "the name is not saved yet");
    await click(`upload-export-${CAT}`);
    await waitUntil(() => db.packages.get(CAT)!.stem === "A_sleeping_cat", "saved under the new name");
    expect(inFolder()).toEqual(FILES);
  });

  it("a text accepted a moment ago is in the files saved for it", async () => {
    const meta = { title: "Set of assorted cafe food icons", description: "Providing refreshing culinary enjoyment for customers with drinks machine cup mug boba donut sandwich", tags: [...MANDATORY_TAGS, "coffee", "cafe", "cup"], name: "coffee" };
    rememberMeta(`sha256:${await sha256HexText(drawing("cat"))}`, { state: "generated", meta });
    await open();
    await lists([FOG, CAT]);
    await click(`upload-export-${CAT}`);
    await waitUntil(() => db.packages.has(CAT) && q("upload-busy") === null, "saved with the draft left out");
    expect(db.packages.get(CAT)!.svg).not.toContain(meta.title);
    await click(`upload-check-${CAT}`);
    await click("upload-meta-accept-selected");
    await waitUntil(() => db.packages.get(CAT)!.svg!.includes(meta.title), "saved again with the accepted text", 8000);
    await waitUntil(() => text(`upload-db-${CAT}`) === "✓ In DB" && text(`upload-status-${CAT}`).includes("Processed"), "the row says so");
    expect(inFolder()).toEqual(FILES);
  });

  it("text that is typed and not accepted yet stays when the list is read again because finished files arrived (2027-01-01)", async () => {
    const meta = { title: "Set of assorted cafe food icons", description: "Providing refreshing culinary enjoyment for customers with drinks machine cup mug boba donut sandwich", tags: [...MANDATORY_TAGS, "coffee", "cafe", "cup"], name: "coffee" };
    rememberMeta(`sha256:${await sha256HexText(drawing("cat"))}`, { state: "accepted", meta });
    await open();
    await lists([FOG, CAT]);
    const field = () => q(`upload-meta-title-${CAT}`) as HTMLInputElement;
    await act(async () => { q(`upload-row-${CAT}`)!.click(); });
    await waitUntil(() => field()?.value === meta.title, "the text is shown");
    await act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field()), "value")!.set!.call(field(), "My own new title"); field().dispatchEvent(new Event("input", { bubbles: true })); });
    await waitUntil(() => field().value === "My own new title", "typed");
    icons.set("owl", drawing("owl"));
    await act(async () => { announceLibraryChanged({ saved: [OWL], removed: [] }); });
    await lists([FOG, CAT, OWL]);
    expect(field().value).toBe("My own new title");
  });

  it("Remove takes an icon out of the database; a file of it in the folder is left as it is", async () => {
    await open();
    await lists([FOG, CAT]);
    await click(`upload-remove-${CAT}`);
    await lists([FOG]);
    await waitUntil(() => !icons.has("cat"), "it left the database");
    await click(`upload-remove-${FOG}`);
    await lists([]);
    expect(icons.size).toBe(0);
    const file = (root.children.get("architecture") as FakeDir).children.get("fog_AI.svg.json") as unknown as { getFile: () => Promise<File> };
    expect(JSON.parse(await (await file.getFile()).text()).review).toBe("approved");
  });

  it("follows the database: an icon saved to it appears, one read again shows its new drawing", async () => {
    await open();
    await lists([FOG, CAT]);
    icons.set("owl", drawing("owl"));
    await act(async () => { announceLibraryChanged({ saved: [OWL], removed: [] }); });
    await lists([FOG, CAT, OWL]);
  });

  it("a database that does not answer: the reason, an empty list, never the folder's icons", async () => {
    db.down = true;
    await open();
    await lists([]);
    await waitUntil(() => /helper is not running/.test(text("upload-toast")), "the reason is said");
    db.down = false;
    await click("upload-rescan");
    await lists([FOG, CAT]);
  });
});

describe("drawings read from the database", () => {
  it("those asked for while a request is on its way go together in the next one, each asked for once", async () => {
    const asked: string[][] = [];
    const read = drawingReader(async (ids) => { asked.push([...ids]); await new Promise((r) => setTimeout(r, 1)); return Object.fromEntries(ids.filter((id) => id !== "none").map((id) => [id, `<svg id="${id}"/>`])); });
    const got = await Promise.all(["a", "b", "c", "b", "none"].map(read));
    expect(got).toEqual(['<svg id="a"/>', '<svg id="b"/>', '<svg id="c"/>', '<svg id="b"/>', null]);
    expect(asked).toEqual([["a"], ["b", "c", "none"]]);
  });
});
