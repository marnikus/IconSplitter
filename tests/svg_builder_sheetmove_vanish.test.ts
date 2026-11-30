// svg_builder_sheetmove_vanish.test.ts — removing a template or artboard moves
// its folder even while files in it come and go (2026-11-30, user: "delete
// template raises 'cannot find folder' but Open location finds it"). The
// browser writes a file through a temporary `*.crswap` twin that is listed for
// a moment and then gone, and the app's own sheet.json writer runs in the
// background — so a file listed a moment ago may not be there to copy. A file
// that vanished is nothing to move; a folder already gone is already removed.
// Any other failure still stops the move and names the folder.
import { describe, expect, it } from "vitest";
import { moveSheetFolder } from "../src/svgBuilder/sheetmove";
import { FakeDir, FakeFile } from "./helpers/fakefs";

const gone = () => new DOMException("A requested file or directory could not be found at the time an operation was processed.", "NotFoundError");

function tree(): { root: FakeDir; tpl: FakeDir } {
  const root = new FakeDir("root");
  const sheets = new FakeDir("_artboard_sheets");
  const tpl = new FakeDir("tpl");
  root.children.set("_artboard_sheets", sheets);
  sheets.children.set("tpl", tpl);
  tpl.children.set("template.json", new FakeFile("template.json", 2, 1, "{}"));
  return { root, tpl };
}
const MOVE = { from: "_artboard_sheets/tpl", to: "_artboard_sheets/.removed versions/tpl~x" };
const trash = (root: FakeDir) => ((root.children.get("_artboard_sheets") as FakeDir).children.get(".removed versions") as FakeDir | undefined)?.children.get("tpl~x") as FakeDir | undefined;

describe("moving a sheet folder", () => {
  it("a file that vanished while copying is skipped; the rest moves and the source is removed", async () => {
    const { root, tpl } = tree();
    const temp = new FakeFile("sheet.json.crswap");
    temp.getFile = async () => { throw gone(); };
    tpl.children.set("sheet.json.crswap", temp);
    expect(await moveSheetFolder(root, MOVE)).toBe(true);
    expect([...trash(root)!.children.keys()]).toEqual(["template.json"]);
    expect((root.children.get("_artboard_sheets") as FakeDir).children.has("tpl")).toBe(false);
  });

  it("the browser's temporary *.crswap files are never copied", async () => {
    const { root, tpl } = tree();
    tpl.children.set("preview.png.crswap", new FakeFile("preview.png.crswap"));
    await moveSheetFolder(root, MOVE);
    expect([...trash(root)!.children.keys()]).toEqual(["template.json"]);
  });

  it("a source already gone when it is removed counts as removed", async () => {
    const { root } = tree();
    const sheets = root.children.get("_artboard_sheets") as FakeDir;
    sheets.removeEntry = async (name: string) => { sheets.children.delete(name); throw gone(); };
    expect(await moveSheetFolder(root, MOVE)).toBe(true);
    expect(trash(root)).toBeDefined();
  });

  it("any other failure stops the move and names the folder", async () => {
    const { root, tpl } = tree();
    const locked = new FakeFile("preview.png");
    locked.getFile = async () => { throw new DOMException("locked", "NoModificationAllowedError"); };
    tpl.children.set("preview.png", locked);
    await expect(moveSheetFolder(root, MOVE)).rejects.toThrow(/_artboard_sheets\/tpl/);
    expect((root.children.get("_artboard_sheets") as FakeDir).children.has("tpl")).toBe(true); // nothing lost
    expect(trash(root)).toBeUndefined(); // the half copy is cleared
  });
});
