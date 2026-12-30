// @vitest-environment happy-dom
// group_filter.test.tsx — groups on 🗄 Database (2026-12-30, docs/current/sor/library-db-groups.md; user: "use only groups and
// it a virtual group where icons belong but not use any folders"). The Group filter replaces the Folder filter in Generate
// SVG, SVG to upload and the SVG builder; ⚙ Groups makes, renames and removes groups; "Move to group…" moves the checked
// icons. The helper's real database answers (tests/helpers/reallibrary).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LibraryIconSummary } from "../src/lib/library/client";
import { groupName, groupOptions, keepsGroup, listedGroupPicks, parseGroupPick, type LibraryGroup } from "../src/lib/library/groups";
import { DEFAULT_CONFIG } from "../src/lib/svgBuilder/config";
import { categoriesOf, filterAssets } from "../src/lib/svgBuilder/assets";
import { DEFAULT_SELECTION_RECIPE, poolOf, recipeCaption } from "../src/lib/svgBuilder/selection";
import { addGroup, dropGroup, groupsNow, moveIcons, refreshGroups, resetGroups } from "../src/library/groupstore";
import { onLibraryChanged, type LibraryNews } from "../src/library/news";
import { applyEntry } from "../src/state/apply";
import type { NewEntry } from "../src/state/HistoryProvider";
import { assetOfLibrary } from "../src/svgBuilder/librarysource";
import { selectionActions } from "../src/svgBuilder/actions/selection";
import type { BuilderActionContext } from "../src/svgBuilder/actiontypes";
import { DEFAULT_BUILDER_LIST_VIEW, parseBuilderListView } from "../src/svgBuilder/listview";
import GroupFilter from "../src/ui/GroupFilter";
import MoveToGroup from "../src/ui/MoveToGroup";
import { parseUploadListView } from "../src/upload/listview";
import { visibleRows as uploadRows } from "../src/upload/rowlist";
import { ALL_UPLOAD_FILTER, type UploadRow } from "../src/upload/types";
import { settle, waitUntil } from "./helpers/quiet";
import { realLibrary, savedIcon, type RealLibrary } from "./helpers/reallibrary";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const GROUPS: LibraryGroup[] = [{ id: 0, name: "Ungrouped", count: 2 }, { id: 1, name: "Picked", count: 2794 }, { id: 2, name: "test_process_6", count: 1797 }];

describe("the choices and what is shown", () => {
  it("offers every group with its count; a pick is a group id", () => {
    expect(groupOptions(GROUPS)).toEqual([["all", "All groups"], ["0", "Ungrouped (2)"], ["1", "Picked (2,794)"], ["2", "test_process_6 (1,797)"]]);
    expect(parseGroupPick(["2", "F:\\icons", 7])).toBe("2");
    expect(parseGroupPick({ not: ["1"] })).toEqual({ not: ["1"] });
    expect(parseGroupPick(undefined)).toBe("all");
  });
  it("one group, several, or all but these; no group is Ungrouped", () => {
    const ids = [0, 1, 2, undefined], kept = (want: Parameters<typeof keepsGroup>[0]) => ids.filter(keepsGroup(want));
    expect(kept("all")).toEqual(ids);
    expect(kept("1")).toEqual([1]);
    expect(kept(["0", "2"])).toEqual([0, 2, undefined]);
    expect(kept({ not: ["1"] })).toEqual([0, 2, undefined]);
  });
  it("a group that is gone is no pick; the name comes from the list, then from the icon's own line", () => {
    expect(listedGroupPicks(["9", "2"], GROUPS)).toBe("2");
    expect(listedGroupPicks({ not: ["9"] }, GROUPS)).toBe("all");
    expect(groupName(1, GROUPS, "old name")).toBe("Picked");
    expect(groupName(7, GROUPS, "Told")).toBe("Told");
    expect(groupName(undefined, [])).toBe("Ungrouped");
  });
  it("the saved list views keep group picks and drop the folder picks of before", () => {
    expect(parseUploadListView({ filter: { group: { not: ["2"] }, fromFolder: "F:\\x" } }).filter).toMatchObject({ group: { not: ["2"] } });
    expect(parseBuilderListView({ group: ["1", "2"], fromFolder: ["F:\\x"] })).toEqual({ query: "", category: "All", sort: "name", group: ["1", "2"] });
  });
});

const summary = (id: string, over: Partial<LibraryIconSummary> = {}): LibraryIconSummary => ({
  id, name: id, label: `Icon ${id}`, style: "base", category: "a", fingerprint: "1:1", version: 1, title: "", description: "", tags: [], usage: [], usedIn: [],
  sourceRoot: "a + b", sourcePath: `${id}.svg`, approvedAt: "", updatedAt: "", svgBytes: 10, exported: false, ...over,
});

describe("the lists", () => {
  it("the builder's icons carry their group, never the folder, and are filtered by it", () => {
    const assets = [assetOfLibrary(summary("a", { groupId: 1, group: "Picked", folder: "F:\\icons\\Picked" })), assetOfLibrary(summary("b", { groupId: 2 })), assetOfLibrary(summary("c"))];
    expect(assets.map((a) => [a.groupId, a.group, "folder" in a])).toEqual([[1, "Picked", false], [2, undefined, false], [0, undefined, false]]);
    expect(filterAssets(assets, "", "All", "1").map((a) => a.id)).toEqual(["a"]);
    expect(filterAssets(assets, "", "All", { not: ["1"] }).map((a) => a.id)).toEqual(["b", "c"]);
  });
  it("the builder's categories are no folder names: a Filtered sheet draws from the picked groups", () => {
    const assets = [summary("a", { groupId: 1, group: "Picked", category: "asset 6" }), summary("b", { groupId: 2, group: "Food", category: "bread-loaf_0B" }), summary("c", { category: "asset 6" })].map(assetOfLibrary);
    expect(categoriesOf(assets)).toEqual(["All", "Food", "Picked", "Ungrouped"]);
    const recipe = { ...DEFAULT_SELECTION_RECIPE, mode: "filtered" as const, category: "asset 6" }, drawn = (group: "all" | "1" | { not: string[] }) => poolOf(assets, [], { ...recipe, group }).map((a) => a.id);
    expect(drawn("all")).toEqual(["a", "b", "c"]);
    expect(drawn("1")).toEqual(["a"]);
    expect(drawn({ not: ["1"] })).toEqual(["b", "c"]);
    expect(recipeCaption({ ...recipe, group: "1" })).toBe("Random from the picked groups");
    expect(recipeCaption({ ...recipe, group: "all" })).toBe("Random from every group");
  });
  it("Filtered: a picked group draws the sheet from it at once; a group that was removed leaves the sheet as it is", () => {
    const assets = [summary("a", { groupId: 1 }), summary("b", { groupId: 2 }), summary("c", { groupId: 2 })].map(assetOfLibrary);
    const model: Record<string, unknown> = { recipe: { ...DEFAULT_SELECTION_RECIPE, mode: "filtered" }, listView: DEFAULT_BUILDER_LIST_VIEW, libraryRepo: {}, seed: 1, lockedIds: [], excludedIds: [], config: DEFAULT_CONFIG };
    let placed: readonly string[] = ["a"];
    const ctx = { model, assets, pickable: assets, profiles: [], reference: { image: null }, layout: { capacity: 2 }, get placedIds() { return placed; },
      dispatch: (patch: object) => Object.assign(model, patch), say: () => undefined, setChecked: (next: { checked: string[] }) => { placed = next.checked; } } as unknown as BuilderActionContext;
    const a = selectionActions(() => ctx);
    a.setGroup("2");
    expect([[...placed].sort(), model.listView]).toEqual([["b", "c"], { ...DEFAULT_BUILDER_LIST_VIEW, group: "2" }]);
    a.dropGroupPick("all");
    expect([[...placed].sort(), model.listView]).toEqual([["b", "c"], DEFAULT_BUILDER_LIST_VIEW]);
    expect(model.recipe).not.toHaveProperty("group"); // the filter keeps the pick, a saved preset has none
  });
  it("SVG to upload's rows are filtered by group; search finds the group, not the folder path", () => {
    const row = (id: string, groupId: number, group: string) => ({ source: { id, svgName: `${id}.svg`, svgPath: `F_drive/batch_7/${id}.svg`, approvedValid: 1, database: true, groupId, group }, record: null, stale: false, meta: { state: "empty" } }) as unknown as UploadRow;
    const rows = [row("a", 1, "Picked"), row("b", 2, "test_process_6")];
    expect(uploadRows(rows, { ...ALL_UPLOAD_FILTER, group: "2" }, "name").map((r) => r.source.id)).toEqual(["b"]);
    expect(uploadRows(rows, { ...ALL_UPLOAD_FILTER, search: "picked" }, "name").map((r) => r.source.id)).toEqual(["a"]);
    expect(uploadRows(rows, { ...ALL_UPLOAD_FILTER, search: "batch_7" }, "name")).toEqual([]);
  });
});

describe("on screen, against the real database", () => {
  let db: RealLibrary, ui: Root | null = null, host: HTMLElement | null = null;
  beforeEach(async () => {
    resetGroups();
    db = await realLibrary();
    await db.post("/library/icons/put", { icons: [savedIcon("apple"), savedIcon("bread"), savedIcon("cake")] });
    vi.stubGlobal("fetch", vi.fn(db.fetch));
  });
  afterEach(() => { act(() => ui?.unmount()); host?.remove(); vi.unstubAllGlobals(); db.close(); });
  const show = (node: React.ReactNode) => {
    host = document.createElement("div");
    document.body.append(host);
    ui = createRoot(host);
    act(() => ui!.render(node));
    return (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  };
  const type = (el: HTMLElement | null, text: string) => act(() => {
    const input = el as HTMLInputElement, set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    set.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const names = () => groupsNow().map((g) => `${g.name}:${g.count}`);

  it("⚙ Groups makes, renames and removes a group; its icons go to Ungrouped", async () => {
    const at = show(<GroupFilter testid="x-group" value="all" onChange={() => undefined} />);
    await waitUntil(() => groupsNow().length > 0, "groupsNow().length > 0");
    act(() => at("x-group-manage")!.click());
    type(at("groups-new-name"), "Bakery");
    await act(async () => { at("groups-new")!.click(); });
    await waitUntil(() => names().includes("Bakery:0"), "names().includes('Bakery:0')");
    const id = groupsNow().find((g) => g.name === "Bakery")!.id;
    await db.post("/library/groups/move", { ids: ["bread", "cake"], group: id });
    await refreshGroups();
    act(() => at(`groups-rename-${id}`)!.click());
    type(at(`groups-name-${id}`), "Oven");
    await act(async () => { at(`groups-save-${id}`)!.click(); });
    await waitUntil(() => names().includes("Oven:2"), "names().includes('Oven:2')");
    expect(at("groups-row-0")!.textContent).toContain("always there");
    const asks = vi.fn(() => false);
    vi.stubGlobal("confirm", asks); // removed at once, as everywhere: Undo brings it back
    await act(async () => { at(`groups-remove-${id}`)!.click(); });
    await waitUntil(() => names().join() === "Ungrouped:3", "names().join() === 'Ungrouped:3'");
    expect(at("groups-note")!.textContent).toContain("2 icon(s) are Ungrouped now");
    expect((await db.post<{ icons: unknown[] }>("/library/icons/list")).icons).toHaveLength(3); // no icon was removed
    expect(asks).not.toHaveBeenCalled();
  });

  it("Undo brings a removed group back with its icons, and takes a move back; Redo does it again", async () => {
    const steps: NewEntry[] = [], record = (e: NewEntry | undefined) => { if (e !== undefined) steps.push(e); };
    const step = (n: number, side: "before" | "after") => applyEntry({ ...steps[n], id: "x", at: "", v: 2 }, steps[n][side]);
    const made = await addGroup("Bakery"), bakery = { id: made.id!, name: "Bakery", count: 0 };
    record((await moveIcons(["bread", "cake"], bakery)).entry);
    record((await dropGroup(bakery.id, "Bakery")).entry);
    expect(steps.map((s) => [s.type, s.label])).toEqual([["libraryGroups", "Move 2 icons to “Bakery”"], ["libraryGroups", "Remove the group “Bakery”"]]);
    const news: LibraryNews[] = [], off = onLibraryChanged((n) => news.push(n));
    expect(await step(1, "before")).toBe(true);
    expect(names()).toEqual(["Ungrouped:1", "Bakery:2"]);
    expect(news).toContainEqual({ saved: ["bread", "cake"], removed: [] }); // the open lists show it
    expect(await step(0, "before")).toBe(true);
    expect(names()).toEqual(["Ungrouped:3", "Bakery:0"]);
    expect(await step(0, "after")).toBe(true);
    expect(await step(1, "after")).toBe(true);
    expect(names()).toEqual(["Ungrouped:3"]);
    db.down = true;
    expect(await step(1, "before")).toBe(false); // the helper does not answer: the step stays where it is
    expect(await applyEntry({ ...steps[0], id: "x", at: "", v: 2 }, { seq: "1" })).toBe(false);
    off();
  });

  it("the filter lists the groups and drops the pick of a group that is gone", async () => {
    const onChange = vi.fn();
    const at = show(<GroupFilter testid="x-group" value={["9", "0"]} onChange={onChange} />);
    await waitUntil(() => onChange.mock.calls.length > 0, "onChange.mock.calls.length > 0");
    expect(onChange).toHaveBeenCalledWith("0");
    act(() => at("x-group")!.click());
    expect(at("x-group-opt-0")!.closest("label")!.textContent).toContain("Ungrouped (3)");
    expect(at("x-group-invert")).not.toBeNull();
  });

  it("Move to group… moves the checked icons, into a new group too, and tells the lists which icons changed", async () => {
    const news: LibraryNews[] = [], off = onLibraryChanged((n) => news.push(n)), done = vi.fn();
    const at = show(<MoveToGroup testid="x-move" ids={["apple", "bread"]} onDone={done} />);
    await waitUntil(() => groupsNow().length > 0, "groupsNow().length > 0");
    act(() => at("x-move")!.click());
    type(at("x-move-new-name"), "Fruit");
    await act(async () => { at("x-move-new")!.click(); });
    await waitUntil(() => done.mock.calls.length > 0, "done.mock.calls.length > 0");
    expect(done).toHaveBeenCalledWith(expect.objectContaining({ ok: true, text: "2 icon(s) moved to “Fruit”" }));
    expect(news).toContainEqual({ saved: ["apple", "bread"], removed: [] });
    const icons = (await db.post<{ icons: Array<{ id: string; group: string }> }>("/library/icons/list")).icons;
    expect(Object.fromEntries(icons.map((i) => [i.id, i.group]))).toEqual({ apple: "Fruit", bread: "Fruit", cake: "Ungrouped" });
    act(() => at("x-move")!.click());
    await act(async () => { at("x-move-to-0")!.click(); });
    await settle(50);
    expect(done).toHaveBeenLastCalledWith(expect.objectContaining({ ok: true, text: "2 icon(s) moved to “Ungrouped”" }));
    off();
  });
});
