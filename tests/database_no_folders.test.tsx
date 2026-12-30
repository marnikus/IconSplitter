// @vitest-environment happy-dom
// database_no_folders.test.tsx — on 🗄 Database the app works without any folder (2026-12-28,
// docs/current/sor/database-without-folders.md; user: "the goal is to completely work without any folder … so I need a
// complete split, tested, without using or reading folders or any JSON files"). The browser has a remembered folder under
// every key, and that folder notes whatever is asked of it: nothing may be. The database is the helper's real one.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { getAppState, resetAppStore } from "../src/state/appstore";
import { startEdit } from "../src/state/editvisit";
import { setLibraryMode } from "../src/state/librarymode";
import { ROOT_KEYS, resetTabRoots } from "../src/state/tabroot";
import { serializePairMeta, withReview } from "../src/lib/pairmeta";
import { refreshGroups, resetGroups } from "../src/library/groupstore";
import { resetDatabaseRoot } from "../src/library/svgroot";
import { resetLibrarySent } from "../src/svgBuilder/actions/librarysource";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { settle, waitUntil } from "./helpers/quiet";
import { pairFile } from "./helpers/pairfile";
import { drawing, realLibrary, savedIcon, type RealLibrary } from "./helpers/reallibrary";
import { svgVersion } from "./helpers/svgpair";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const store = vi.hoisted(() => ({ folder: null as unknown, asked: [] as string[] }));
vi.mock("../src/batch/store", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/batch/store")>(),
  saveHandles: vi.fn(async () => undefined),
  loadHandles: vi.fn(async (key: string) => { store.asked.push(key); return store.folder === null ? null : { source: store.folder }; }),
}));

/** Everything that was asked of a folder. */
let touched: string[] = [];
/** The same folder, but every question to it (and to what is in it) is noted — and refused while `closed`. */
let closed = false;
function watched<T extends object>(target: T, name: string): T {
  return new Proxy(target, { get(of, key) {
    const value = Reflect.get(of, key, of) as unknown;
    if (typeof value !== "function" || key === "constructor") return value;
    return (...args: unknown[]) => {
      touched.push(`${name}.${String(key)}(${String(args[0] ?? "")}) ${closed ? new Error("who").stack?.split("\n").filter((l) => l.includes("/src/")).slice(0, 8).map((l) => l.trim()).join(" < ") : ""}`);
      if (closed) throw new DOMException("a folder was used on 🗄 Database", "NotAllowedError");
      const out = (value as (...a: unknown[]) => unknown).apply(of, args);
      return out instanceof Promise ? out.then((got) => (got instanceof FakeDir || got instanceof FakeFile ? watched(got, `${name}/${got.name}`) : got)) : out;
    };
  } });
}

const SVG = drawing(2), PAIR = pairFile("fruit", "folder_only_0B.png", { versions: [svgVersion("fruit/folder_only_0B.svg", { version: 1, review: "approved" })] }), OWN = PAIR.id;
function workFolder(): FakeDir {
  const root = new FakeDir("work"), dir = new FakeDir("fruit"), meta = serializePairMeta(withReview(PAIR, "approved"));
  root.children.set("fruit", dir);
  for (const f of [new FakeFile("folder_only_0B.png", 20, 3100, "ai"), new FakeFile("folder_only_0B.svg", SVG.length, 3400, SVG), new FakeFile("folder_only_0B.svg.json", meta.length, 3500, meta)]) dir.children.set(f.name, f);
  return root;
}

let db: RealLibrary, host: HTMLDivElement, ui: Root;
const q = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
/** What went wrong is said with what is on the screen. */
const seen = (id: string, what: string, ms?: number) => waitUntil(() => q(id) !== null, what, ms)
  .catch((e: Error) => { throw new Error(`${e.message} · asked ${[...new Set(db.asked)].join(" ")} · ${host.innerText.slice(-900)}`); });
const click = async (id: string) => {
  await waitUntil(() => q(id) !== null, `element ${id}`);
  await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await settle(0);
};
/** The database holds exactly these icons, soon. */
const holds = async (ids: string[], what: string) => {
  for (let i = 0; i < 40 && (await icons()).join() !== ids.join(); i++) await settle(100);
  expect([what, ...await icons()]).toEqual([what, ...ids]);
};
const TABS = ["tab-batch", "tab-selection-v2", "tab-generate-svg", "tab-upload", "tab-svg-builder", "tab-stock-upload", "tab-sheets"];
async function visitAll(): Promise<void> {
  for (const tab of TABS) { await click(tab); await settle(300); }
}
const icons = async (): Promise<string[]> => (await db.post<{ icons: { id: string }[] }>("/library/icons/list")).icons.map((i) => i.id).sort();

beforeEach(async () => {
  localStorage.clear(); resetAppStore(); resetLibrarySent(); resetDatabaseRoot(); resetTabRoots(); resetGroups();
  touched = []; closed = false; store.asked = []; store.folder = watched(workFolder(), "work");
  db = await realLibrary();
  await db.post("/library/icons/put", { icons: [savedIcon("apple")] });
  await db.post("/library/icons/put", { icons: [savedIcon("apple", { version: 2 }), savedIcon("bread", { folder: "Q:\\work\\two" })] });
  vi.stubGlobal("fetch", vi.fn(db.fetch));
  (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = async () => { touched.push("picker"); throw new Error("no folder is opened on 🗄 Database"); };
  host = document.createElement("div");
  document.body.appendChild(host);
  ui = createRoot(host);
});
afterEach(async () => { await act(async () => { ui.unmount(); }); host.remove(); vi.unstubAllGlobals(); db.close(); });

const start = async () => { await act(async () => { ui.render(<Workbench />); }); await settle(300); };
/** No folder was used, looked up in the browser's store, or read through the helper. */
function expectNoFolder(): void {
  expect(touched).toEqual([]);
  expect(store.asked.filter((key) => Object.values(ROOT_KEYS).includes(key) || key === "__svgBuilderSheets__")).toEqual([]);
  expect(db.asked.filter((at) => /^\/(find-folder|open-folder|folder\/|library\/files\/)/.test(at))).toEqual([]);
}

describe("🗄 Database with remembered folders", () => {
  it("every tab opens and lists the database's icons; no folder is touched", async () => {
    closed = true;
    setLibraryMode("database");
    await start();
    await visitAll();
    await click("tab-generate-svg");
    await seen("svg-row-apple", "the icon's row");
    expect(q(`svg-row-${OWN}`)).toBeNull();
    expect(q("svg-open-folder")).toBeNull();
    await click("tab-upload");
    await waitUntil(() => q("upload-row-bread") !== null, "the icon in SVG to upload");
    expect(q("upload-open-folder")).toBeNull();
    await click("tab-svg-builder");
    await waitUntil(() => q("builder-library-count")?.textContent === "2", "the builder's icons");
    expect(q("builder-database-row")).not.toBeNull();
    expect(q("builder-open-folder")).toBeNull();
    await click("tab-stock-upload");
    expect(q("stock-open-folder")).toBeNull();
    expectNoFolder();
  });

  it("the database does not answer (or not yet): no tab asks for a folder instead", async () => {
    db.down = true;
    setLibraryMode("database");
    await start();
    for (const tab of TABS.filter((t) => t !== "tab-sheets")) {
      await click(tab);
      expect([tab, /(open|pick|choose) (a|the)( workspace root)? folder/i.exec(host.textContent ?? "")?.[0] ?? null]).toEqual([tab, null]);
      await settle(200);
      expect([tab, /(open|pick|choose) (a|the)( workspace root)? folder/i.exec(host.textContent ?? "")?.[0] ?? null]).toEqual([tab, null]);
    }
    expect(host.textContent).toMatch(/Database not available/);
  });

  it("Move to group… is in every list of icons: SVG to upload moves the checked one, and ↶ Undo takes it back", async () => {
    closed = true;
    setLibraryMode("database");
    await start();
    await click("tab-upload");
    await waitUntil(() => q("upload-row-bread") !== null, "the icon in SVG to upload");
    await click("upload-check-bread");
    const { group } = await db.post<{ group: { id: number } }>("/library/groups/create", { name: "Bakery" });
    const groupOf = async () => (await db.post<{ icons: Array<{ id: string; group: string }> }>("/library/icons/list")).icons.find((i) => i.id === "bread")!.group;
    await click("upload-move-group");
    await act(async () => { await refreshGroups(); });
    await click(`upload-move-group-to-${group.id}`);
    await waitUntil(() => /Bakery/.test(q("upload-row-bread")?.textContent ?? ""), "the row says its new group");
    expect(await groupOf()).toBe("Bakery");
    await click("hist-undo");
    await waitUntil(() => /Ungrouped/.test(q("upload-row-bread")?.textContent ?? ""), "the row says Ungrouped again");
    expect(await groupOf()).toBe("Ungrouped");
    expectNoFolder();
  });

  it("the tabs that work with pictures say so, and lead to 📁 Folders", async () => {
    setLibraryMode("database");
    await start();
    await click("tab-batch");
    expect(q("batch-shell-outer")).toBeNull();
    expect(q("batch-folder-only")).not.toBeNull();
    await click("tab-selection-v2");
    expect(q("v2-panel")).toBeNull();
    expectNoFolder();
    await click("v2-folder-only-switch");
    await waitUntil(() => q("v2-panel") !== null, "Selection V2");
    expect(q("v2-folder-only")).toBeNull();
  });

  it("deciding, Remove, a version and their Undo work on the database alone", async () => {
    closed = true;
    setLibraryMode("database");
    await start();
    await click("tab-generate-svg");
    await waitUntil(() => q("svg-row-apple") !== null, "the icon's row");
    await click("svg-decline-apple");
    await holds(["bread"], "the icon taken out");
    expect(q("svg-row-apple")).not.toBeNull();
    await click("hist-undo");
    await holds(["apple", "bread"], "the icon back");
    await click("svg-remove-bread");
    await waitUntil(() => q("svg-row-bread") === null, "the row gone");
    await holds(["apple"], "removed");
    await click("hist-undo");
    await waitUntil(() => q("svg-row-bread") !== null, "the row back");
    await holds(["apple", "bread"], "back again");
    expectNoFolder();
  });

  it("✎ Edit in a list opens the icon from the database; one that is not there says so without naming a folder to open", async () => {
    closed = true;
    setLibraryMode("database");
    await start();
    await click("tab-upload");
    await click("upload-edit-bread");
    await waitUntil(() => q("svg-row-bread") !== null && q("svg-row-apple") === null, "this icon alone", 8000);
    await waitUntil(() => /^✎ “bread.*” — only this icon is shown$/.test(q("edit-return-text")?.textContent ?? ""), "the line names it");
    await click("edit-return");
    expect(getAppState().tab).toBe("upload");
    await act(async () => { startEdit({ to: "generateSvg", ids: ["pair_elsewhere"], name: "owl" }); });
    await waitUntil(() => /“owl” is not in the database/.test(q("edit-return-text")?.textContent ?? ""), "it says why", 8000);
    expect(q("edit-return-text")!.textContent).not.toMatch(/Open folder|open the folder/);
    expectNoFolder();
  }, 20_000);

  it("turned from 📁 Folders to 🗄 Database, the folder is let go at once — and opened again on the way back", async () => {
    await start();
    await visitAll();
    await click("tab-generate-svg");
    await seen(`svg-row-${OWN}`, "the folder's row", 4000);
    expect(touched.length).toBeGreaterThan(0);
    await act(async () => { setLibraryMode("database"); });
    await settle(300);
    touched = []; closed = true; store.asked = []; db.asked.length = 0;
    await visitAll();
    await click("tab-generate-svg");
    await waitUntil(() => q("svg-row-apple") !== null, "the database's row");
    expect(q(`svg-row-${OWN}`)).toBeNull();
    expectNoFolder();
    closed = false;
    await act(async () => { setLibraryMode("folder"); });
    await waitUntil(() => q(`svg-row-${OWN}`) !== null, "the folder's row again", 4000);
    expect(q("svg-row-apple")).toBeNull();
    expect(getAppState().tab).toBe("generateSvg");
  });
});
