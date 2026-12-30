// list_view_persist.test.tsx — Generate SVG, SVG to upload and Upload remember
// their list view across a reload (2026-11-06): every filter (one value or
// several), the search text, the sort and Generate SVG's direction arrow. Batch
// and Selection V2 already did. Stored values are validated on read (RULE 13):
// anything unknown falls back to the default.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { ALL_SVG_FILTER } from "../src/lib/svglist";
import { LIST_VIEW_KEYS, loadListView, useSaveListView } from "../src/state/listviewstore";
import { loadSvgListView } from "../src/svg/listview";
import { loadUploadListView } from "../src/upload/listview";
import { loadStockListView } from "../src/stockupload/listview";
import { ANY_CREATED as ANY } from "../src/lib/createdrange";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => { for (const k of Object.values(LIST_VIEW_KEYS)) localStorage.removeItem(k); });
const put = (key: string, v: unknown) => localStorage.setItem(key, JSON.stringify(v));

describe("Generate SVG", () => {
  it("restores filters (several values), search, sort and direction", () => {
    put(LIST_VIEW_KEYS.svg, { filter: { generation: ["generating", "generated"], review: "pending", search: "fog" }, sort: "name", sortDir: "desc" });
    expect(loadSvgListView()).toEqual({ filter: { generation: ["generating", "generated"], review: "pending", search: "fog", style: "all", folders: "all", group: "all" }, sort: "name", sortDir: "desc" });
  });
  it("falls back to the defaults for anything unknown or a damaged entry", () => {
    put(LIST_VIEW_KEYS.svg, { filter: { generation: "bogus", review: ["nope"], search: 4 }, sort: "sideways", sortDir: "up" });
    expect(loadSvgListView()).toEqual({ filter: ALL_SVG_FILTER, sort: "date", sortDir: "desc" });
    localStorage.setItem(LIST_VIEW_KEYS.svg, "{broken");
    expect(loadSvgListView().filter).toEqual(ALL_SVG_FILTER);
  });
});

describe("SVG to upload and Upload", () => {
  it("SVG to upload restores package, metadata, badges, search, styles and sort", () => {
    put(LIST_VIEW_KEYS.upload, { filter: { status: ["processed", "stale"], metadata: "accepted", badge: ["none", "rb1"], search: "x", style: ["base", "bold_isometric"], fromFolder: "F:\\icons", group: ["3", "x"] }, sort: "status" });
    // a folder pick saved before groups (2026-12-30) is not read any more; a group pick is its id
    expect(loadUploadListView()).toEqual({ filter: { status: ["processed", "stale"], metadata: "accepted", badge: ["none", "rb1"], search: "x", style: ["base", "bold_isometric"], group: "3", created: ANY }, sort: "status" });
    put(LIST_VIEW_KEYS.upload, { filter: { status: "weird", badge: [3] }, sort: "nope" });
    expect(loadUploadListView()).toEqual({ filter: { status: "all", metadata: "all", badge: "all", search: "", style: "all", group: "all", created: ANY }, sort: "name" });
  });
  it("Upload restores format, badges, search and sort", () => {
    put(LIST_VIEW_KEYS.stock, { filter: { format: ["svg", "eps"], badge: "adobe-stock", search: "cat" }, sort: "name" });
    expect(loadStockListView()).toEqual({ filter: { format: ["svg", "eps"], badge: "adobe-stock", search: "cat", kind: "all", style: "all", iconCount: "all", created: ANY, problemsOnly: false, changedOnly: false }, sort: "name" });
    put(LIST_VIEW_KEYS.stock, { filter: { kind: "sheets", style: ["base", "colored_wiggle"] }, sort: "name" }); // Type (2026-12-08) + Styles (2026-12-04)
    expect(loadStockListView().filter).toMatchObject({ kind: "sheets", style: ["base", "colored_wiggle"] });
    put(LIST_VIEW_KEYS.stock, { filter: { style: [7] }, sort: "name" });
    expect(loadStockListView().filter.style).toBe("all");
    expect(loadListView("no-such-key", () => 7)).toBe(7);
  });
  // 2026-12-29 (user): "add in tabs new sorting option (date creating - range to sort group of created icons)"
  it("both keep the Created range and the created sorts; a bad range is any, From after To is swapped", () => {
    put(LIST_VIEW_KEYS.upload, { filter: { created: { from: "2026-12-28", to: "2026-12-20" } }, sort: "created-oldest" });
    expect(loadUploadListView()).toMatchObject({ filter: { created: { from: "2026-12-20", to: "2026-12-28" } }, sort: "created-oldest" });
    put(LIST_VIEW_KEYS.stock, { filter: { created: { from: "2026-12-20", to: null } }, sort: "created-newest" });
    expect(loadStockListView()).toMatchObject({ filter: { created: { from: "2026-12-20", to: null } }, sort: "created-newest" });
    put(LIST_VIEW_KEYS.stock, { filter: { created: "last week" }, sort: "created-sideways" });
    expect(loadStockListView()).toMatchObject({ filter: { created: ANY }, sort: "path" });
  });
});

describe("saving", () => {
  it("writes the view whenever it changes", async () => {
    const host = document.createElement("div");
    const ui = createRoot(host);
    function Probe({ v }: { v: object }) { useSaveListView(LIST_VIEW_KEYS.stock, v); return null; }
    await act(async () => { ui.render(<Probe v={{ sort: "name" }} />); });
    expect(JSON.parse(localStorage.getItem(LIST_VIEW_KEYS.stock) ?? "{}")).toEqual({ sort: "name" });
    await act(async () => { ui.render(<Probe v={{ sort: "path" }} />); });
    expect(JSON.parse(localStorage.getItem(LIST_VIEW_KEYS.stock) ?? "{}")).toEqual({ sort: "path" });
    act(() => ui.unmount());
  });

  it("each tab starts from the saved view and saves it", () => {
    const src = (p: string) => readFileSync(p, "utf8");
    expect(src("src/svg/statemodel.ts")).toContain("loadSvgListView()");
    expect(src("src/upload/statemodel.ts")).toContain("loadUploadListView()");
    expect(src("src/stockupload/model.ts")).toContain("loadStockListView()");
    for (const f of ["src/svg/statemodel.ts", "src/upload/statemodel.ts", "src/stockupload/useStockUpload.ts"]) expect(src(f)).toContain("useSaveListView(");
  });
});
