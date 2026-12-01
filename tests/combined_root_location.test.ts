// combined_root_location.test.ts — 📂 Location with combined folders (2026-12-01,
// user: "problems to open some artboards … no error, just not able to open the
// path it shows"). A combined root has no single full path, so Location showed
// a relative path (or "A + B/…") that Explorer cannot open. The place is now
// built from the MEMBER folder that really holds the item: its own full path.
import { beforeEach, describe, expect, it } from "vitest";
import { combineRoots, homeRootOf } from "../src/lib/combinedroot";
import { clearKnownRoots, rememberKnownRoot } from "../src/lib/knownroots";
import { placeOf } from "../src/ui/locate";
import { FakeDir, FakeFile } from "./helpers/fakefs";

function lib(name: string, folder: string, file: string): FakeDir {
  const root = new FakeDir(name), sheets = new FakeDir("_artboard_sheets"), d = new FakeDir(folder);
  root.children.set("_artboard_sheets", sheets);
  sheets.children.set(folder, d);
  d.children.set(file, new FakeFile(file));
  return root;
}

beforeEach(() => clearKnownRoots());

describe("where an item of a combined root really is", () => {
  it("the member that holds the folder (or file) is its home; an unknown path falls to the first member", async () => {
    const a = lib("Picked", "tplA", "template.json"), b = lib("test_process_6", "tplB", "template.json");
    const root = await combineRoots(a, b);
    expect(await homeRootOf(root, "_artboard_sheets/tplB")).toBe(b);
    expect(await homeRootOf(root, "_artboard_sheets/tplA/template.json")).toBe(a);
    expect(await homeRootOf(root, "_artboard_sheets/nowhere")).toBe(a);
    expect(await homeRootOf(a, "anything")).toBe(a); // a plain folder is its own home
  });

  it("Location names the member's own full path — a folder in the second library opens there", async () => {
    const a = lib("Picked", "tplA", "template.json"), b = lib("test_process_6", "tplB", "template.json");
    rememberKnownRoot(a, "F:\\Stocks 2026\\Picked");
    rememberKnownRoot(b, "F:\\Stocks 2026\\test_process_6");
    const root = await combineRoots(a, b);
    // a row's path names a file: its folder is what opens (the file selected in it)
    expect((await placeOf(root, "_artboard_sheets/tplB/template.json")).folder).toBe("F:\\Stocks 2026\\test_process_6\\_artboard_sheets\\tplB");
    const file = await placeOf(root, "_artboard_sheets/tplA/template.json");
    expect(file.file).toBe("F:\\Stocks 2026\\Picked\\_artboard_sheets\\tplA\\template.json");
    expect(file.folder).toBe("F:\\Stocks 2026\\Picked\\_artboard_sheets\\tplA");
  });
});
