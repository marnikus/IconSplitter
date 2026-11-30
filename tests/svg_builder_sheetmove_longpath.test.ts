// svg_builder_sheetmove_longpath.test.ts — removing works for files Windows can
// barely hold (2026-12-01, the user's template "…white_red_palette_id28883":
// 55 sheet files have paths of 253–259 characters). The browser writes a file
// through a temporary `<name>.crswap` twin — 7 characters more — so such a file
// cannot be COPIED to a path as long as its own. Now: (1) a file is renamed
// into the trash when the browser can (no copy, no twin); (2) the trash place
// is at least 8 characters shorter than the source; (3) a file that still
// cannot be written is left out, counted and said — it never blocks the removal.
import { describe, expect, it } from "vitest";
import { SHEETS_TRASH, trashFolderOf, trashStamp } from "../src/lib/svgBuilder/removal";
import { moveSheetFolders } from "../src/svgBuilder/sheetmove";
import { FakeDir, FakeFile } from "./helpers/fakefs";

const gone = () => new DOMException("A requested file or directory could not be found at the time an operation was processed.", "NotFoundError");
const MOVE = { from: "_artboard_sheets/tpl", to: "_artboard_sheets/.removed versions/x" };

function tree(files: string[]): { root: FakeDir; tpl: FakeDir; sheets: FakeDir } {
  const root = new FakeDir("root"), sheets = new FakeDir("_artboard_sheets"), tpl = new FakeDir("tpl");
  root.children.set("_artboard_sheets", sheets);
  sheets.children.set("tpl", tpl);
  for (const f of files) tpl.children.set(f, new FakeFile(f, 3, 1, f));
  return { root, tpl, sheets };
}
const trashOf = (sheets: FakeDir) => (sheets.children.get(".removed versions") as FakeDir | undefined)?.children.get("x") as FakeDir | undefined;

describe("the trash place leaves room for the browser's temporary twin", () => {
  it("is at least 8 characters shorter than the source for the real folder", () => {
    const from = "_artboard_sheets/2026-11/2026-11-22/icon-sheet_sheet_21_icons_white_red_palette_id28883";
    const to = trashFolderOf(from, trashStamp(new Date(2026, 11, 1, 10, 0, 0), "ab12"));
    expect(to.startsWith(`${SHEETS_TRASH}/2026`)).toBe(true);
    expect(from.length - to.length).toBeGreaterThanOrEqual(8);
  });
});

describe("moving files the browser can barely write", () => {
  it("a file is renamed into the trash when the browser can — nothing is copied", async () => {
    const { root, tpl, sheets } = tree(["long.jpeg"]);
    const file = tpl.children.get("long.jpeg") as FakeFile & { move?: (dir: FakeDir, name: string) => Promise<void> };
    let copied = false;
    file.getFile = async () => { copied = true; throw gone(); };
    file.move = async (dir, name) => { tpl.children.delete("long.jpeg"); dir.children.set(name, file); };
    expect(await moveSheetFolders(root, [MOVE])).toBe(0);
    expect(copied).toBe(false);
    expect(trashOf(sheets)?.children.has("long.jpeg")).toBe(true);
    expect(sheets.children.has("tpl")).toBe(false);
  });

  it("a file that cannot be written in the trash is left out and counted — the removal still happens", async () => {
    const { root, sheets } = tree(["ok.json", "too-long.jpeg"]);
    const trashRoot = await sheets.getDirectoryHandle(".removed versions", { create: true });
    const bin = await trashRoot.getDirectoryHandle("x", { create: true });
    const make = bin.getFileHandle.bind(bin);
    bin.getFileHandle = async (name: string, opts?: { create?: boolean }) => { if (name === "too-long.jpeg") throw gone(); return make(name, opts); };
    expect(await moveSheetFolders(root, [MOVE])).toBe(1);
    expect([...bin.children.keys()]).toEqual(["ok.json"]);
    expect(sheets.children.has("tpl")).toBe(false); // removed, as asked
  });

  it("a rename that fails falls back to the copy", async () => {
    const { root, tpl, sheets } = tree(["a.json"]);
    (tpl.children.get("a.json") as FakeFile & { move?: () => Promise<void> }).move = async () => { throw new Error("not supported here"); };
    expect(await moveSheetFolders(root, [MOVE])).toBe(0);
    expect(trashOf(sheets)?.children.has("a.json")).toBe(true);
  });
});
