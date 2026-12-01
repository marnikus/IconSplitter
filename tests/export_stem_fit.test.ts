// export_stem_fit.test.ts — an export file name the folder can really WRITE
// (2026-12-01, user: "after registering this new artboard the app is unable to
// export it — raises an error"). The browser writes `<name>` through a temporary
// `<name>.crswap` twin, 7 characters longer, and Windows allows 260 characters.
// (1) The fit used to probe only `<stem>.jpeg`: a stem that just fitted passed
// and its file then could not be written. (2) A hand-made folder with a long
// name made even the fallback working name too long, and the export failed.
import { describe, expect, it } from "vitest";
import { fitStemToDir } from "../src/upload/renameexport";
import { FakeDir } from "./helpers/fakefs";

/** A folder that refuses any file whose name is longer than `max` characters (the rest of the path is already "used"). */
function tightDir(max: number): FakeDir {
  const dir = new FakeDir("export");
  const make = dir.getFileHandle.bind(dir);
  dir.getFileHandle = async (name: string, opts?: { create?: boolean }) => {
    if (opts?.create === true && name.length > max) throw new DOMException("A requested file or directory could not be found at the time an operation was processed.", "NotFoundError");
    return make(name, opts);
  };
  return dir;
}

describe("the export name leaves room for the browser's temporary twin", () => {
  it("a name whose .jpeg just fits but whose twin does not is shortened", async () => {
    const desired = "Set_of_assorted_cafe_food_icons_with_drinks"; // 43 + ".jpeg" = 48
    const stem = await fitStemToDir(tightDir(50), desired, "sheet_v1");
    expect(`${stem}.jpeg.crswap`.length).toBeLessThanOrEqual(50);
    expect(stem).not.toBe(desired);
    expect(stem.endsWith("_")).toBe(false);
  });

  it("a long working name of a hand-made folder is shortened too, instead of failing the export", async () => {
    const work = "my_very_long_hand_made_template_folder_name_for_construction_site_icons_v1"; // 74
    const stem = await fitStemToDir(tightDir(40), work, work);
    expect(`${stem}.jpeg.crswap`.length).toBeLessThanOrEqual(40);
    expect(stem.length).toBeGreaterThan(0);
  });

  it("nothing fits: the shortest safe name, never the one that fails", async () => {
    const work = "averyveryverylongnamewithoutanywordboundaryatallinsideit_v1";
    expect(await fitStemToDir(tightDir(20), work, work)).toBe("sheet");
  });

  it("a short working name in a roomy folder is used as it is", async () => {
    expect(await fitStemToDir(new FakeDir("export"), "sheet_work_v1", "sheet_work_v1")).toBe("sheet_work_v1");
  });
});
