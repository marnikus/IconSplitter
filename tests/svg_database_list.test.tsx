// @vitest-environment happy-dom
// svg_database_list.test.tsx — Generate SVG's list on 🗄 Database (2026-12-28, docs/current/sor/svg-from-database.md): the
// database's icons, each with its place, group and the versions the database has; only an icon that changed is asked
// for again; a database that does not answer leaves an empty list and its reason. The helper's real database answers.
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readTextAt } from "../src/lib/fs";
import { resetGroups } from "../src/library/groupstore";
import { announceLibraryChanged } from "../src/library/news";
import { databaseRoot, readDatabaseIcons, resetDatabaseRoot } from "../src/library/svgroot";
import { resetAppStore } from "../src/state/appstore";
import { setLibraryMode } from "../src/state/librarymode";
import Workbench from "../src/ui/Workbench";
import { settle, waitUntil } from "./helpers/quiet";
import { drawing, realLibrary, savedIcon, type RealLibrary } from "./helpers/reallibrary";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("../src/batch/store", async (importOriginal) => ({ ...await importOriginal<typeof import("../src/batch/store")>(), saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) }));

let db: RealLibrary;
const put = (...icons: unknown[]) => db.post("/library/icons/put", { icons });
beforeEach(async () => {
  localStorage.clear(); resetAppStore(); resetDatabaseRoot(); resetGroups();
  db = await realLibrary();
  await put(savedIcon("apple"), savedIcon("bread", { folder: "Q:\\work\\two" }));
  await put(savedIcon("apple", { version: 3 }));
  vi.stubGlobal("fetch", vi.fn(db.fetch));
  setLibraryMode("database");
});
afterEach(() => { vi.unstubAllGlobals(); db.close(); });

async function read(ids?: string[]) {
  const got = await readDatabaseIcons(ids);
  if (!got.ok) throw new Error(got.reason);
  return got.found;
}

describe("the database's icons as rows", () => {
  it("each has its group (never a folder), is approved, and offers the versions the database has a drawing of", async () => {
    const made = await db.post<{ group: { id: number } }>("/library/groups/create", { name: "Bakery" });
    await db.post("/library/groups/move", { ids: ["bread"], group: made.group.id });
    const { sources, metas } = await read();
    expect(sources.map((s) => [s.id, s.groupId, s.group, s.database])).toEqual(expect.arrayContaining([["apple", 0, "Ungrouped", true], ["bread", made.group.id, "Bakery", true]]));
    expect(sources.every((s) => !("folder" in s))).toBe(true);
    const apple = metas.get("apple")!;
    expect([apple.review, apple.preferred, apple.versions.map((v) => v.version)]).toEqual(["approved", 3, [1, 3]]); // version 2 was never saved
    for (const v of apple.versions) expect(await readTextAt(databaseRoot(), v.svgPath)).toBe(drawing(v.version));
  });

  it("the stamp says whether anything changed; one icon can be read alone", async () => {
    const first = (await read()).stamp;
    expect((await read()).stamp).toBe(first);
    await put(savedIcon("bread", { version: 2 }));
    expect([...(await read(["bread"])).metas.keys()]).toEqual(["bread"]);
    expect((await read()).stamp).not.toBe(first);
  });

  it("a database that does not answer is a reason, never a throw", async () => {
    db.down = true;
    expect(await readDatabaseIcons()).toMatchObject({ ok: false, reason: expect.stringMatching(/helper is not running/) });
  });
});

describe("the list on the screen", () => {
  let host: HTMLDivElement, ui: Root;
  const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const click = async (id: string) => { await waitUntil(() => q(id) !== null, `element ${id}`); await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); await settle(0); };
  const rows = () => ["apple", "bread", "cake"].filter((id) => q(`svg-row-${id}`) !== null).join();
  beforeEach(async () => { host = document.createElement("div"); document.body.append(host); ui = createRoot(host); });
  afterEach(async () => { await act(async () => { ui.unmount(); }); host.remove(); });
  const open = async () => { await act(async () => { ui.render(<Workbench />); }); await click("tab-generate-svg"); };

  it("follows the database: a new icon comes, one that left stays as declined until the next reading", async () => {
    await open();
    await waitUntil(() => rows() === "apple,bread", "both icons");
    await put(savedIcon("cake"));
    await db.post("/library/icons/remove", { ids: ["bread"] });
    db.asked.length = 0;
    await act(async () => { announceLibraryChanged({ saved: ["cake"], removed: ["bread"] }); });
    await waitUntil(() => rows() === "apple,bread,cake" && /declined/i.test(q("svg-review-bread")?.textContent ?? ""), "the news");
    expect(db.asked.filter((at) => at === "/library/icons/pairs")).toHaveLength(1);
    await click("svg-rescan");
    await waitUntil(() => rows() === "apple,cake", "read again");
  });

  it("groups, never folders: each row names its group, the Group filter and Move to group… work (2026-12-30)", async () => {
    const made = await db.post<{ group: { id: number } }>("/library/groups/create", { name: "Bakery" });
    await db.post("/library/groups/move", { ids: ["bread"], group: made.group.id });
    await open();
    await waitUntil(() => rows() === "apple,bread" && q("svg-persist-bread")?.textContent === "Bakery", "the groups");
    expect(q("svg-persist-apple")!.textContent).toBe("Ungrouped");
    expect(q("svg-target-apple")).toBeNull(); // no folder path
    expect(host.textContent).not.toContain("Q:\\work");
    expect(q("svg-filter-folder")).toBeNull();
    await click("svg-filter-group");
    await click(`svg-filter-group-opt-${made.group.id}`);
    await waitUntil(() => rows() === "bread", "only Bakery");
    await click(`svg-filter-group-opt-${made.group.id}`);
    await waitUntil(() => rows() === "apple,bread", "all again");
    expect(q("svg-move-group")).not.toBeNull();
  });

  it("Move to group… in Generate SVG: the row and SVG to upload follow, the icon's saved time stays", async () => {
    const made = await db.post<{ group: { id: number } }>("/library/groups/create", { name: "Bakery" });
    const before = (await db.post<{ icons: Record<string, unknown> }>("/library/icons/saved")).icons.apple;
    await act(async () => { ui.render(<Workbench />); });
    await click("tab-upload");
    await waitUntil(() => q("upload-group-apple")?.textContent === "Ungrouped", "SVG to upload lists apple");
    await click("tab-generate-svg");
    await waitUntil(() => rows() === "apple,bread", "both icons");
    await click("svg-check-apple");
    await click("svg-move-group");
    await click(`svg-move-group-to-${made.group.id}`);
    await waitUntil(() => q("svg-persist-apple")?.textContent === "Bakery", "the row names its new group");
    expect(q("svg-persist-bread")!.textContent).toBe("Ungrouped");
    await click("tab-upload");
    await waitUntil(() => q("upload-group-apple")?.textContent === "Bakery", "SVG to upload follows");
    expect((await db.post<{ icons: Record<string, unknown> }>("/library/icons/saved")).icons.apple).toEqual(before);
  });

  it("no answer: an empty list and the reason; ↻ Read again fills it", async () => {
    db.down = true;
    await open();
    await waitUntil(() => /helper is not running/.test(host.textContent ?? ""), "the reason");
    expect(rows()).toBe("");
    db.down = false;
    await click("svg-rescan");
    await waitUntil(() => rows() === "apple,bread", "the icons");
  });
});
