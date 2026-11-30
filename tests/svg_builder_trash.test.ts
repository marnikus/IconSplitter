// svg_builder_trash.test.ts — the sheets' trash (2026-12-01, user: "still unable
// to delete a template … removed sheets should not be kept long: 24 hours max,
// then cleaned"). (1) Windows refuses paths over 260 characters: a removed
// folder's place in `.removed versions` used to be LONGER than where it came
// from (`<name>~<stamp>`), so a template with long export file names could not
// be removed at all. Its place is now never longer than its own path. (2) What
// waits in a `.removed versions` folder for more than 24 hours is deleted.
import { describe, expect, it } from "vitest";
import { SHEETS_TRASH, trashFolderOf, trashStamp } from "../src/lib/svgBuilder/removal";
import { purgeSheetTrash, trashedAt } from "../src/svgBuilder/trashpurge";
import { FakeDir, FakeFile } from "./helpers/fakefs";

const STAMP = trashStamp(new Date(2026, 11, 1, 10, 0, 0), "ab12");

describe("a removed folder's place in the trash", () => {
  it("is never longer than the path it came from — the real case: 255 characters stayed under Windows' 260", () => {
    const from = "_artboard_sheets/2026-11/2026-11-22/icon-sheet_sheet_21_icons_white_red_palette_id28883";
    const to = trashFolderOf(from, STAMP);
    expect(to.startsWith(`${SHEETS_TRASH}/`)).toBe(true);
    expect(to.length).toBeLessThanOrEqual(from.length);
    expect(to).toContain(STAMP);
  });

  it("keeps the start of the name after the stamp, as room allows; two stamps never collide", () => {
    expect(trashFolderOf("_artboard_sheets/2026-11/2026-11-22/icon-sheet_sheet_21_icons_white_red_palette_id28883", STAMP)).toMatch(/~icon-sheet/);
    expect(trashFolderOf("_artboard_sheets/2026-11/2026-11-22/a", `${STAMP}-1`)).not.toBe(trashFolderOf("_artboard_sheets/2026-11/2026-11-22/a", `${STAMP}-2`));
  });
});

describe("the trash is emptied after 24 hours", () => {
  const now = new Date(2026, 11, 2, 12, 0, 0);
  const old = trashStamp(new Date(2026, 11, 1, 11, 0, 0), "aaaa"); // 25 h ago
  const young = trashStamp(new Date(2026, 11, 2, 9, 0, 0), "bbbb"); // 3 h ago

  function tree(): { root: FakeDir; trash: FakeDir; inner: FakeDir } {
    const root = new FakeDir("root");
    const sheets = new FakeDir("_artboard_sheets");
    const trash = new FakeDir(".removed versions");
    root.children.set("_artboard_sheets", sheets);
    sheets.children.set(".removed versions", trash);
    for (const name of [`${old}~tpl`, `old-name~${old}`, `${young}~tpl`, "no-stamp-here"]) trash.children.set(name, new FakeDir(name));
    // a sheet file's older copy kept beside its artboard
    const art = new FakeDir("art");
    const inner = new FakeDir(".removed versions");
    sheets.children.set("art", art);
    art.children.set(".removed versions", inner);
    inner.children.set(`sheet.json~${old}`, new FakeFile(`sheet.json~${old}`));
    inner.children.set(`sheet.json~${young}`, new FakeFile(`sheet.json~${young}`));
    art.children.set("sheet.json", new FakeFile("sheet.json"));
    return { root, trash, inner };
  }

  it("reads when an entry was removed from its stamp (either name form)", () => {
    expect(trashedAt(`${old}~tpl`)?.getTime()).toBe(new Date(2026, 11, 1, 11, 0, 0).getTime());
    expect(trashedAt(`old-name~${old}`)?.getTime()).toBe(new Date(2026, 11, 1, 11, 0, 0).getTime());
    expect(trashedAt("no-stamp-here")).toBeNull();
  });

  it("deletes what is older than 24 hours — in every .removed versions under _artboard_sheets — and nothing else", async () => {
    const { root, trash, inner } = tree();
    const n = await purgeSheetTrash(root, now);
    expect(n).toBe(3);
    expect([...trash.children.keys()].sort()).toEqual([`${young}~tpl`, "no-stamp-here"].sort());
    expect([...inner.children.keys()]).toEqual([`sheet.json~${young}`]);
    expect(((root.children.get("_artboard_sheets") as FakeDir).children.get("art") as FakeDir).children.has("sheet.json")).toBe(true);
  });

  it("no _artboard_sheets folder: nothing happens", async () => {
    expect(await purgeSheetTrash(new FakeDir("root"), now)).toBe(0);
  });
});
