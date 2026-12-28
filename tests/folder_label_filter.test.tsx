// folder_label_filter.test.tsx — the Folder filter on 🗄 Database (2026-12-28, docs/current/sor/library-db-folder-label.md; user:
// "keep it as label from the folder it was taken and added to the DB"): it reads the label of each icon, and one component
// is used by Generate SVG, SVG to upload and the SVG builder. No folder is opened for it.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { folderChoices, keepsFolder, parseFromFolder } from "../src/lib/folderlabel";
import type { LibraryIconSummary } from "../src/lib/library/client";
import { filterAssets } from "../src/lib/svgBuilder/assets";
import FolderLabelFilter from "../src/ui/FolderLabelFilter";
import { assetOfLibrary } from "../src/svgBuilder/librarysource";
import { parseBuilderListView } from "../src/svgBuilder/listview";
import { visibleRows as uploadRows } from "../src/upload/rowlist";
import { parseUploadListView } from "../src/upload/listview";
import { ALL_UPLOAD_FILTER, type UploadRow } from "../src/upload/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const PICKED = "F:\\icons\\batch_7\\Picked", TEST6 = "F:\\icons\\test_6", OTHER = "F:\\icons\\batch_8\\Picked";

describe("the choices", () => {
  it("are the last names of the folders, with the one above when two are the same; an icon without one is a choice too", () => {
    expect(folderChoices([TEST6, PICKED, TEST6])).toEqual([[PICKED, "Picked"], [TEST6, "test_6"]]);
    expect(folderChoices([PICKED, OTHER, ""])).toEqual([[PICKED, "batch_7 › Picked"], [OTHER, "batch_8 › Picked"], ["(none)", "No folder noted"]]);
    expect(folderChoices(["/home/me/icons", TEST6]).map(([, text]) => text)).toEqual(["icons", "test_6"]);
  });
  it("are none when every icon is from the same folder", () => {
    expect(folderChoices([TEST6, TEST6])).toEqual([]);
    expect(folderChoices([])).toEqual([]);
  });
});

describe("what is shown", () => {
  const all = [PICKED, TEST6, OTHER, ""], kept = (want: Parameters<typeof keepsFolder>[0]) => all.filter(keepsFolder(want, all));
  it("one folder, several, or all but these", () => {
    expect(kept("all")).toEqual(all);
    expect(kept(undefined)).toEqual(all);
    expect(kept(TEST6)).toEqual([TEST6]);
    expect(kept([PICKED, "(none)"])).toEqual([PICKED, ""]);
    expect(kept({ not: [PICKED] })).toEqual([TEST6, OTHER, ""]);
  });
  it("a folder no icon has any more hides nothing", () => {
    expect(kept("F:\\gone")).toEqual(all);
    expect(kept({ not: ["F:\\gone"] })).toEqual(all);
    expect(kept(["F:\\gone", TEST6])).toEqual([TEST6]);
  });
  it("is read back from the saved view, value by value", () => {
    expect(parseFromFolder([PICKED, 7, ""])).toBe(PICKED);
    expect(parseFromFolder(undefined)).toBe("all");
    expect(parseUploadListView({ filter: { fromFolder: { not: [TEST6] } } }).filter.fromFolder).toEqual({ not: [TEST6] });
    expect(parseBuilderListView({ fromFolder: [PICKED, TEST6] }).fromFolder).toEqual([PICKED, TEST6]);
  });
});

const summary = (id: string, folder?: string): LibraryIconSummary => ({
  id, name: id, label: `Icon ${id}`, style: "base", category: "a", fingerprint: "1:1", version: 1, title: "", description: "", tags: [], usage: [], usedIn: [],
  sourceRoot: "a + b", sourcePath: `${id}.svg`, approvedAt: "", updatedAt: "", svgBytes: 10, exported: false, ...(folder === undefined ? {} : { folder }),
});

describe("the lists", () => {
  it("the builder's icons carry the label and are filtered by it", () => {
    const assets = [assetOfLibrary(summary("a", PICKED)), assetOfLibrary(summary("b", TEST6)), assetOfLibrary(summary("c"))];
    expect(assets.map((a) => a.folder)).toEqual([PICKED, TEST6, undefined]);
    expect(filterAssets(assets, "", "All", PICKED).map((a) => a.id)).toEqual(["a"]);
    expect(filterAssets(assets, "", "All").map((a) => a.id)).toEqual(["a", "b", "c"]);
  });
  it("SVG to upload's rows are filtered by it", () => {
    const row = (id: string, folder?: string) => ({ source: { id, svgName: `${id}.svg`, svgPath: `${id}.svg`, approvedValid: 1, folder }, record: null, stale: false, meta: { state: "empty" } }) as unknown as UploadRow;
    const rows = [row("a", PICKED), row("b", TEST6)];
    expect(uploadRows(rows, { ...ALL_UPLOAD_FILTER, fromFolder: TEST6 }, "name").map((r) => r.source.id)).toEqual(["b"]);
    expect(uploadRows(rows, ALL_UPLOAD_FILTER, "name")).toHaveLength(2);
  });
});

describe("the control", () => {
  let ui: Root | null = null, host: HTMLElement | null = null;
  afterEach(() => { act(() => ui?.unmount()); host?.remove(); });
  const show = (labels: readonly string[], value: Parameters<typeof keepsFolder>[0], onChange = vi.fn()) => {
    host = document.createElement("div");
    document.body.append(host);
    ui = createRoot(host);
    act(() => ui!.render(<FolderLabelFilter testid="x-folder" labels={labels} value={value} onChange={onChange} />));
    return { onChange, at: (id: string) => host!.querySelector<HTMLElement>(`[data-testid="${id}"]`) };
  };
  it("says what is picked and picks a folder", () => {
    const { at, onChange } = show([PICKED, TEST6, OTHER], TEST6);
    expect(at("x-folder")!.textContent).toContain("test_6");
    act(() => at(`x-folder-opt-${PICKED}`.replace(/\\/g, "\\\\"))!.click());
    expect(onChange).toHaveBeenCalledWith([PICKED, TEST6]); // both, in the order they are listed
  });
  it("is not there when it has nothing to choose, and does not name a folder no icon has", () => {
    expect(show([PICKED, PICKED], "all").at("x-folder")).toBeNull();
    act(() => ui?.unmount()); host?.remove();
    expect(show([PICKED, TEST6], "F:\\gone").at("x-folder")!.textContent).toContain("All folders");
  });
});
