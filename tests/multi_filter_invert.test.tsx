// multi_filter_invert.test.tsx — "Invert" in every filter dropdown (2026-12-08,
// user: "select Adobe Stock only, then click Invert near All badges to get all
// items that are NOT Adobe Stock; add it to any similar filter drop list").
// An inverted filter keeps its picked values and passes the rows that match
// NONE of them — so a row with Adobe + another badge is left out too, and a
// badge made later needs no new tick. Stored as `{ not: [...] }`.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  anyOf, dropFromMulti, invertMulti, isAllPicked, isInverted, multiText, parseAnyMulti, parseMulti, pickedOf, toggleMulti, type Multi,
} from "../src/lib/multifilter";
import { rowMatchesBadges } from "../src/lib/upload/rowbadge";
import { inFolders } from "../src/lib/foldermembers";
import { applySvgFilters, type SvgListFilter, type SvgListRow } from "../src/lib/svglist";
import { parseStyleFilter } from "../src/lib/svgBuilder/iconstyles";
import { parseSvgListView } from "../src/svg/listview";
import MultiSelect from "../src/ui/MultiSelect";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const OPTS = ["a", "b", "c"] as const;
type V = "all" | (typeof OPTS)[number];

describe("an inverted filter value", () => {
  it("inverting keeps the picked values and flips back", () => {
    const not = invertMulti<V>("a", "all");
    expect(not).toEqual({ not: ["a"] });
    expect(isInverted(not)).toBe(true);
    expect(pickedOf(not, "all")).toEqual(["a"]);
    expect(isAllPicked(not, "all")).toBe(false);
    expect(invertMulti(not, "all")).toBe("a");
    expect(invertMulti<V>(["a", "b"], "all")).toEqual({ not: ["a", "b"] });
    expect(invertMulti(invertMulti<V>(["a", "b"], "all"), "all")).toEqual(["a", "b"]);
    expect(isInverted<V>("a")).toBe(false);
  });

  it("nothing picked has nothing to invert", () => {
    expect(invertMulti<V>("all", "all")).toBe("all");
  });

  it("a row passes when it matches NONE of the picked values", () => {
    const not: Multi<V> = { not: ["a", "b"] };
    expect(anyOf(not, "all", (w) => w === "a")).toBe(false);
    expect(anyOf(not, "all", (w) => w === "c")).toBe(true);
  });

  it("ticking options keeps it inverted; unticking the last one is no filter", () => {
    let v: Multi<V> = { not: ["a"] };
    v = toggleMulti(v, "c", "all", OPTS);
    expect(v).toEqual({ not: ["a", "c"] });
    v = toggleMulti(v, "b", "all", OPTS);
    expect(v).toEqual({ not: ["a", "b", "c"] }); // "none of them" is not "all"
    v = toggleMulti({ not: ["a"] }, "a", "all", OPTS);
    expect(v).toBe("all");
    expect(toggleMulti<V>({ not: ["a"] }, "all", "all", OPTS)).toBe("all");
  });

  it("is said, stored and cleaned like any other value", () => {
    expect(multiText<V>({ not: ["a", "b"] }, "all", (x) => x.toUpperCase())).toBe("Not A + B");
    expect(parseMulti({ not: ["a", "bogus", "a"] }, ["all", ...OPTS], "all")).toEqual({ not: ["a"] });
    expect(parseMulti({ not: [] }, ["all", ...OPTS], "all")).toBe("all");
    expect(parseMulti({ not: "a" }, ["all", ...OPTS], "all")).toBe("all");
    expect(parseAnyMulti({ not: ["b1", "", "b2"] }, "all")).toEqual({ not: ["b1", "b2"] });
    expect(parseAnyMulti({ nope: 1 }, "all")).toBe("all");
    expect(dropFromMulti({ not: ["b1", "b2"] }, "b2", "all")).toEqual({ not: ["b1"] });
    expect(dropFromMulti({ not: ["b1"] }, "b1", "all")).toBe("all");
  });
});

describe("what the tabs show", () => {
  it("badges: NOT Adobe leaves out a row that has Adobe among others, keeps a row with no badge", () => {
    const want = { not: ["adobe"] };
    expect(rowMatchesBadges(["adobe"], want)).toBe(false);
    expect(rowMatchesBadges(["adobe", "shutter"], want)).toBe(false);
    expect(rowMatchesBadges(["shutter"], want)).toBe(true);
    expect(rowMatchesBadges([], want)).toBe(true);
  });

  it("Generate SVG styles: NOT a style shows the rows of the other styles", () => {
    const row = (id: string, styleName: string) => ({ id, name: id, relPath: id, generation: "generated", review: "pending", styleName }) as unknown as SvgListRow;
    const rows = [row("a", "base"), row("b", "wiggle"), row("c", "flat")];
    const ids = (style: SvgListFilter["style"]) => applySvgFilters(rows, { generation: "all", review: "all", search: "", style }).map((r) => r.id);
    expect(ids(["style:wiggle", "style:flat"])).toEqual(["b", "c"]);
    expect(ids({ not: ["style:wiggle", "style:flat"] })).toEqual(["a"]);
    expect(ids({ not: ["base"] })).toEqual(["b", "c"]);
  });

  it("stored views keep an inverted filter", () => {
    expect(parseSvgListView({ filter: { style: { not: ["style:wiggle", "bogus"] }, folders: { not: ["folder:1", "x"] } } }).filter)
      .toMatchObject({ style: { not: ["style:wiggle"] }, folders: { not: ["folder:1"] } });
    expect(parseStyleFilter({ not: ["wiggle"] })).toEqual({ not: ["wiggle"] });
  });

  it("combined folders: NOT the first folder shows the other ones", () => {
    const folderOf = new Map([["x", 0], ["y", 1]]);
    expect(inFolders("x", { not: ["folder:0"] }, folderOf)).toBe(false);
    expect(inFolders("y", { not: ["folder:0"] }, folderOf)).toBe(true);
    expect(inFolders("unknown", { not: ["folder:0"] }, folderOf)).toBe(true);
  });
});

describe("the Invert checkbox of the dropdown", () => {
  let host: HTMLDivElement;
  let ui: Root;
  beforeEach(() => { host = document.createElement("div"); document.body.append(host); ui = createRoot(host); });
  afterEach(() => { act(() => ui.unmount()); host.remove(); });
  const options: [string, string][] = [["all", "All badges"], ["adobe", "Adobe Stock"], ["shutter", "Shutterstock"]];
  const show = async (value: Multi<string>, onChange = vi.fn()) => {
    await act(async () => { ui.render(<MultiSelect label="Badges" testid="b" value={value} options={options} onChange={onChange} />); });
    return onChange;
  };
  const invert = () => host.querySelector("[data-testid=b-invert]") as HTMLInputElement;

  it("sits in the first row, next to the all option, and inverts what is picked", async () => {
    const onChange = await show("adobe");
    const head = host.querySelector("[data-testid=b-menu] .multi-select-head") as HTMLElement;
    expect(head.contains(invert())).toBe(true);
    expect(head.contains(host.querySelector("[data-testid=b-opt-all]"))).toBe(true);
    expect(head.textContent).toContain("Invert");
    expect(invert().checked).toBe(false);
    await act(async () => { invert().click(); });
    expect(onChange).toHaveBeenLastCalledWith({ not: ["adobe"] });
  });

  it("an inverted filter says so, keeps its ticks and flips back", async () => {
    const onChange = await show({ not: ["adobe"] });
    expect(host.querySelector("[data-testid=b]")?.textContent).toContain("Not Adobe Stock");
    expect(invert().checked).toBe(true);
    expect((host.querySelector("[data-testid=b-opt-adobe]") as HTMLInputElement).checked).toBe(true);
    expect((host.querySelector("[data-testid=b-opt-all]") as HTMLInputElement).checked).toBe(false);
    await act(async () => { (host.querySelector("[data-testid=b-opt-shutter]") as HTMLInputElement).click(); });
    expect(onChange).toHaveBeenLastCalledWith({ not: ["adobe", "shutter"] });
    await act(async () => { invert().click(); });
    expect(onChange).toHaveBeenLastCalledWith("adobe");
  });

  it("with nothing picked there is nothing to invert", async () => {
    await show("all");
    expect(invert().disabled).toBe(true);
  });

  it("the all option is still the first box of the menu", async () => {
    await show("adobe");
    expect(host.querySelector("[data-testid=b-menu] input")).toBe(host.querySelector("[data-testid=b-opt-all]"));
  });
});
