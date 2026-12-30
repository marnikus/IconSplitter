// @vitest-environment happy-dom
// database_no_folder_words.test.tsx — on 🗄 Database no tab names a folder, a path or a file on disk (2026-12-30,
// docs/current/sor/library-db-groups.md; user: "why the folders exist for database here? … remove anything linked to a folder,
// all connections should be designed inside the DB only"). The whole app on the real database code, with icons, a template,
// sheets and finished files: every text, tooltip, label and choice on the screen is read.
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { setLibraryMode } from "../src/state/librarymode";
import { press, q, sheetApp } from "./helpers/sheetapp";
import { settle, waitUntil } from "./helpers/quiet";

vi.mock("../src/batch/store", async (importOriginal) => ({ ...await importOriginal<typeof import("../src/batch/store")>(), saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) }));
sheetApp();

const FOLDER = /folder|\bpath\b|[A-Z]:\\|_split_output|_artboard_sheets|\.removed versions|\d{4}-\d\d\/|export\.json|\.svg\.json|📁|📂|🗂/i;
/**
 * What may name one: the switch to 📁 Folders itself and the lines that lead to it (pictures and new icons are made there),
 * the tab of that name, the import the user asked for (it takes the versions out of the old folders, once), the database
 * file's own place, Download (into a folder the user picks), and the folder on a stock's own server ("Remote folder").
 */
const MAY = ["tab-batch", "library-mode", "svg-statusbar", "svg-import-files", "batch-folder-only", "v2-folder-only", "storage-status", "-database-row", "upload-download-selected", "stock-ftp-"];
const allowed = (el: Element): boolean => { for (let e: Element | null = el; e !== null; e = e.parentElement) if (MAY.some((id) => (e as HTMLElement).dataset?.testid?.includes(id))) return true; return false; };

function folderWords(): string[] {
  const out = new Set<string>(), add = (el: Element, text: string | null) => {
    if (text !== null && FOLDER.test(text) && !allowed(el)) out.add(`${el.closest("[data-testid]")?.getAttribute("data-testid") ?? "?"}: ${text.replace(/\s+/g, " ").trim().slice(0, 150)}`);
  };
  for (const el of document.body.querySelectorAll("*")) {
    for (const node of el.childNodes) if (node.nodeType === 3) add(el, node.textContent);
    for (const name of ["title", "aria-label", "placeholder"]) add(el, el.getAttribute(name));
  }
  return [...out];
}
const seen = async (tab: string, ready: string): Promise<string[]> => {
  await press(tab);
  await waitUntil(() => q(ready) !== null, `${ready} is there`, 8000);
  await settle(100);
  return folderWords();
};

describe("🗄 Database on the screen", () => {
  it("no list, filter, sort, button or tooltip names a folder", async () => {
    expect(await seen("tab-generate-svg", "svg-row-apple")).toEqual([]);
    expect(await seen("tab-upload", "upload-row-apple")).toEqual([]);
    expect(await seen("tab-stock-upload", "stock-row-both")).toEqual([]);
    expect(await seen("tab-svg-builder", "builder-artboard-both")).toEqual([]);
  }, 30_000);

  it("the windows neither: Get data, the export menu and its formats, Auto upload, Groups", async () => {
    await press("builder-get-data");
    expect([q("builder-get-data-field-svg") !== null, q("builder-get-data-field-path")]).toEqual([true, null]);
    expect(folderWords()).toEqual([]);
    await press("builder-get-data-close");
    await press("builder-export-toggle");
    expect(folderWords()).toEqual([]);
    await press("builder-export-formats");
    expect(q("builder-format-note")!.textContent).toContain("kept in the library database");
    expect(folderWords()).toEqual([]);
    await press("builder-format-close");
    await press("builder-filter-group-manage");
    expect(folderWords()).toEqual([]);
    await press("groups-close");
    await seen("tab-stock-upload", "stock-row-both");
    await press("stock-auto-open");
    for (const stock of ["adobe-stock", "shutterstock"]) { await press(`stock-auto-show-${stock}`); expect(folderWords()).toEqual([]); }
    expect([q("stock-auto-folder"), q("stock-auto-from-database") !== null]).toEqual([null, true]);
  }, 30_000);

  it("the builder's library has the groups, not the old folders as categories; what only folders need is not there", async () => {
    await press("builder-recipe-mode-filtered");
    expect([q("builder-category"), q("builder-recipe-category"), q("builder-filter-group") !== null]).toEqual([null, null, true]);
    expect(["builder-register", "builder-import-library", "builder-auto-register"].map(q)).toEqual([null, null, null]);
    expect(q("builder-auto-save")).not.toBeNull();
  }, 30_000);

  it("📁 Folders keeps all of them", async () => {
    await act(async () => { setLibraryMode("folder"); });
    await settle(100);
    expect(["builder-register", "builder-import-library", "builder-auto-register", "builder-category"].map((id) => q(id) !== null)).toEqual([true, true, true, true]);
    expect([q("builder-filter-group"), folderWords().length > 0]).toEqual([null, true]);
  }, 30_000);
});
