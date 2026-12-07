// export_stem_fit.test.ts — an export file name the folder can really WRITE
// (2026-12-01, user: "after registering this new artboard the app is unable to
// export it — raises an error"). The browser writes `<name>` through a temporary
// `<name>.crswap` twin, 7 characters longer, and Windows allows 260 characters.
// (1) The fit used to probe only `<stem>.jpeg`: a stem that just fitted passed
// and its file then could not be written. (2) A hand-made folder with a long
// name made even the fallback working name too long, and the export failed.
import { describe, expect, it } from "vitest";
import { fitStemToDir, tmpNameOf, writeRefusal } from "../src/lib/upload/stemfit";
import { FakeDir } from "./helpers/fakefs";
import { DeepPairDir, GONE, gone, refusal, TightDir } from "./helpers/tightdir";
import { writeSheetExport, writeSheetExportPrepared } from "../src/svgBuilder/sheetwriter";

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

// 2026-12-08 (user: an icon's export "Failed: A requested file or directory could not be found…"): the "SVG to
// upload" export now fits its name here too. A pair folder sits at any depth, so it asks the disk even about a
// short working name, and an icon is not named `sheet`.
describe("the fit for an icon's export folder", () => {
  it("a short working name is trusted by default — and asked of the disk when the caller says so", async () => {
    const work = "fog_AI_03_v3_colored_wiggle"; // 27; its `.jpeg.crswap` is 39
    expect(await fitStemToDir(tightDir(30), work, work)).toBe(work); // the SVG builder's own short names: no disk call
    expect(await fitStemToDir(tightDir(30), work, work, { probeWorkName: true })).toBe("fog_AI_03_v3"); // 12 + 12 fits 30
  });

  it("the last resort is the caller's", async () => {
    const work = "averyveryverylongnamewithoutanywordboundaryatallinsideit";
    expect(await fitStemToDir(tightDir(20), work, work, { probeWorkName: true, lastResort: "icon" })).toBe("icon");
  });
});

describe("the commit's temporary name", () => {
  it("is short whatever the file's name, the same on every run, and its own per file", async () => {
    const long = `${"Simple_hand_drawn_blue_binoculars_".repeat(4)}icon`;
    const tmp = await tmpNameOf(`${long}.svg`);
    expect(tmp).toMatch(/^_[0-9a-f]{8}\.tmp$/);
    expect(await tmpNameOf(`${long}.svg`)).toBe(tmp);
    expect(await tmpNameOf(`${long}.jpg`)).not.toBe(tmp);
    expect(await tmpNameOf("export.json")).toHaveLength(tmp.length);
  });
});

describe("why a write was refused", () => {
  it("the name is too long for this folder: said with the limit, not with the browser's 'could not be found'", async () => {
    const why = await writeRefusal(new TightDir("export", 30), gone(), "Simple_hand_drawn_blue_binoculars.svg");
    expect(why.message).toBe("“Simple_hand_drawn_blue_binoculars.svg” cannot be written here: its path would pass Windows' 260-character limit. Use a shorter upload file name or move the folder higher.");
    expect(why.message).not.toContain(GONE);
  });

  it("the name fits: something else refused the write, and its own message stays", async () => {
    const busy = refusal("the file is open in another program", "NoModificationAllowedError");
    expect(await writeRefusal(new TightDir("export", 200), busy, "fog.jpg")).toBe(busy);
  });

  it("not even a short name can be made: the folder is the problem", async () => {
    const why = await writeRefusal(new TightDir("export", 0), gone(), "fog.svg");
    expect(why.message).toMatch(/^the export folder cannot be written: it was moved or removed, or its own path is at Windows' 260-character limit/);
  });

  it("asks about the longest name the write makes, and leaves no probe behind", async () => {
    const dir = new TightDir("export", 16); // `fog.svg.crswap` (14) fits; the temporary file's twin (20) does not
    const why = await writeRefusal(dir, gone(), "fog.svg", await tmpNameOf("fog.svg"));
    expect(why.message).toMatch(/^“fog.svg” cannot be written here/);
    expect([...dir.children.keys()]).toEqual([]);
  });
});

// The SVG builder writes its own `<sheet>_v<N>` working name as it is — no disk call, by its export speed contract
// (svg_builder_export_speed) — so a sheet in a folder too deep for that name is still refused. It now says WHY.
describe("the SVG builder's export at the path limit", () => {
  const long = "my_very_long_hand_made_template_folder_name_for_construction_site_icons_v1";
  const text = (s: string) => new TextEncoder().encode(s);
  const files = () => [{ name: `${long}.svg`, bytes: text("<svg/>") }, { name: "export.json", bytes: text("{}") }];
  const WHY = `“${long}.svg” cannot be written here: its path would pass Windows' 260-character limit. Use a shorter upload file name or move the folder higher.`;

  function sheet(room: number): { root: FakeDir; folder: DeepPairDir } {
    const root = new FakeDir("root");
    const folder = new DeepPairDir("artboard_1_site", room);
    root.children.set(folder.name, folder);
    return { root, folder };
  }
  const exported = (folder: DeepPairDir) => [...(folder.children.get("export") as FakeDir).children.keys()];

  it("a file the folder cannot hold is refused with the reason — and export.json, the commit marker, is not written", async () => {
    const { root, folder } = sheet(40);
    await expect(writeSheetExport(root, "artboard_1_site", files())).rejects.toThrow(WHY);
    expect(exported(folder)).toEqual([]);
  });

  it("the batch writer (a prepared export folder) says the same", async () => {
    const { folder } = sheet(40);
    const dir = await folder.getDirectoryHandle("export", { create: true });
    await expect(writeSheetExportPrepared({ dir, existing: [] }, files())).rejects.toThrow(WHY);
    expect(exported(folder)).toEqual([]);
  });

  it("a folder with room writes the package as before", async () => {
    const { root, folder } = sheet(200);
    await writeSheetExport(root, "artboard_1_site", files());
    expect(exported(folder).sort()).toEqual(["export.json", `${long}.svg`].sort());
  });
});
