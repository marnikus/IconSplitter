// upload_style_filter.test.tsx — STYLES filter in SVG to upload (2026-11-30).
// Every registered style (`<row id>~<style>`) is its own row here; the filter
// picks which styles are listed — one, several (their lists combined) or all —
// with the same names as Generate SVG and the builder. Remembered with the
// other filters, validated on read; Clear filters shows every style again.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseUploadListView } from "../src/upload/listview";
import { applyUploadFilters, uploadStyleOptions } from "../src/upload/rowlist";
import { ALL_UPLOAD_FILTER, type UploadListFilter, type UploadListRow } from "../src/upload/types";
import UploadStyleFilter from "../src/upload/UploadStyleFilter";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const IDS = ["cat/a", "cat/a~colored_wiggle", "cat/a~bold_isometric", "cat/b", "cat/b~bold_isometric"];
const row = (id: string): UploadListRow => ({ id, name: `${id}.svg`, relPath: `${id}.svg`, status: "not-exported", metadata: "empty", approvedValid: 1, badges: [] });
const ROWS = IDS.map(row);
const shown = (style: UploadListFilter["style"]) => applyUploadFilters(ROWS, { ...ALL_UPLOAD_FILTER, style }).map((r) => r.id);

describe("which styles are listed", () => {
  it("all styles by default: every row", () => {
    expect(ALL_UPLOAD_FILTER.style).toBe("all");
    expect(shown("all")).toEqual(IDS);
  });

  it("Line stroke only: the base rows", () => {
    expect(shown("base")).toEqual(["cat/a", "cat/b"]);
  });

  it("one style: just its rows", () => {
    expect(shown("bold_isometric")).toEqual(["cat/a~bold_isometric", "cat/b~bold_isometric"]);
  });

  it("several styles: their lists combined", () => {
    expect(shown(["base", "colored_wiggle"])).toEqual(["cat/a", "cat/a~colored_wiggle", "cat/b"]);
  });
});

describe("the options", () => {
  it("All styles, Line stroke, then every style the list has, by name", () => {
    expect(uploadStyleOptions(IDS.map((id) => ({ source: { id } })), "all")).toEqual([
      ["all", "All styles"], ["base", "Line stroke"], ["bold_isometric", "Bold isometric"], ["colored_wiggle", "Colored wiggle"],
    ]);
  });
});

describe("remembered with the other filters", () => {
  it("keeps one or several styles; anything else reads as all styles", () => {
    expect(parseUploadListView({ filter: { style: ["base", "bold_isometric"] } }).filter.style).toEqual(["base", "bold_isometric"]);
    expect(parseUploadListView({ filter: { style: "colored_wiggle" } }).filter.style).toBe("colored_wiggle");
    expect(parseUploadListView({ filter: { style: 42 } }).filter.style).toBe("all");
    expect(parseUploadListView({}).filter.style).toBe("all");
  });
});

describe("the dropdown", () => {
  let host: HTMLDivElement;
  let ui: Root;
  beforeEach(() => { host = document.createElement("div"); document.body.append(host); ui = createRoot(host); });
  afterEach(() => { act(() => ui.unmount()); host.remove(); });

  it("ticking two styles filters to both", async () => {
    const onFilter = vi.fn<(patch: Partial<UploadListFilter>) => void>();
    const options = uploadStyleOptions(IDS.map((id) => ({ source: { id } })), "all");
    const draw = (style: UploadListFilter["style"]) => act(async () => {
      ui.render(<UploadStyleFilter value={style} options={options} onFilter={onFilter} />);
    });
    await draw("all");
    expect(host.querySelector('[data-testid="upload-filter-style"]')?.textContent).toContain("All styles");
    await act(async () => { host.querySelector<HTMLInputElement>('[data-testid="upload-filter-style-opt-base"]')?.click(); });
    expect(onFilter).toHaveBeenLastCalledWith({ style: "base" });
    await draw("base");
    await act(async () => { host.querySelector<HTMLInputElement>('[data-testid="upload-filter-style-opt-bold_isometric"]')?.click(); });
    expect(onFilter).toHaveBeenLastCalledWith({ style: ["base", "bold_isometric"] });
  });
});
