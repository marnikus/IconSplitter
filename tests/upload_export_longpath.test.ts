// upload_export_longpath.test.ts — "SVG to upload" exports into a folder at
// Windows' path limit (2026-12-08, user: "the folder and file exist and should
// be exported correctly but after export it says Failed: A requested file or
// directory could not be found at the time an operation was processed").
//
// The user's row: the `export` folder's path is 143 characters, so a file name
// may take 115; the upload file name built from Title + Description is 155.
// (1) The FIRST export wrote `<upload name>.svg` without asking the folder —
// only a rename of an existing package fitted the name. (2) The commit wrote
// through `<name>.tmp`, 4 characters longer than the file, and the browser
// writes through a `.crswap` twin, 7 more — so even a name that had been fitted
// could not be exported again (41 such packages on the user's disk).
import { describe, expect, it } from "vitest";
import { runExport, type ExportRunArgs } from "../src/upload/runexport";
import { parseExportRecord, type ExportRecord } from "../src/lib/upload/export";
import { DEFAULT_UPLOAD_SETTINGS } from "../src/lib/upload/settings";
import type { UploadRowSource } from "../src/upload/discovery";
import { BinDir, BinFile } from "./helpers/binfakefs";
import { FakeDir, type FakeFile } from "./helpers/fakefs";
import { minimalJpeg } from "./helpers/minijpeg";
import { DeepPairDir, GONE, refusal, TightDir } from "./helpers/tightdir";

const DIR = "_split_output/2026-11/2026-11-01/asset 1/download-icon-06_AI/split_03/_colored_wiggle";
const SVG_NAME = "download-icon-06_AI_03_v3_colored_wiggle_v1.svg";
const WORK = "download-icon-06_03_v3_colored_wiggle_v1"; // no `_AI` in an exported name, also of a styled icon (2026-12-26, name_marker.test.ts)
const SOURCE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="10" y="10" width="80" height="80" fill="#000000"/></svg>`;
/** The user's upload file name: 155 characters. */
const LONG = "Simple_hand_drawn_blue_binoculars_for_distant_observation_and_exploration_Searching_for_new_opportunities_and_discovery_Binoculars_look_for_distant_objects";
/** What 115 characters of room hold: the name's own longest file is `<stem>.jpeg`, written through `<stem>.jpeg.crswap`. */
const FITTED = "Simple_hand_drawn_blue_binoculars_for_distant_observation_and_exploration_Searching_for_new";

const ROW: UploadRowSource = {
  id: "pair_binoculars", base: "download-icon-06", suffix: "", dirPath: DIR, version: 1,
  svgPath: `${DIR}/${SVG_NAME}`, svgName: SVG_NAME, fingerprint: `${SOURCE_SVG.length}:3400`,
  aiPath: `${DIR}/download-icon-06_AI_03_v3_colored_wiggle.png`, metaPath: `${DIR}/download-icon-06_AI_03_v3_colored_wiggle.svg.json`,
  approvedValid: 1,
};

/** The pair folder with its approved SVG. `exported: false` = no `export` folder yet (the first export makes it). */
function pairRoot(room: number, exported = true): { root: BinDir; pair: DeepPairDir; exportDir: TightDir } {
  const root = new BinDir("test_process_6");
  const parts = DIR.split("/");
  let node: FakeDir = root;
  for (const part of parts.slice(0, -1)) {
    const made = new BinDir(part);
    node.children.set(part, made);
    node = made;
  }
  const pair = new DeepPairDir(parts[parts.length - 1], room);
  node.children.set(pair.name, pair);
  pair.children.set(SVG_NAME, new BinFile(SVG_NAME, SOURCE_SVG, 3400));
  const exportDir = new TightDir("export", room);
  if (exported) pair.children.set("export", exportDir);
  return { root, pair, exportDir };
}

function args(root: BinDir, over: Partial<ExportRunArgs> = {}): ExportRunArgs {
  const raster = {
    render: async () => ({ width: 3886, height: 3886 }) as unknown as HTMLCanvasElement,
    encode: async () => minimalJpeg(3886, 3886),
  };
  return {
    root, row: ROW, settings: { ...DEFAULT_UPLOAD_SETTINGS }, defaults: { ...DEFAULT_UPLOAD_SETTINGS }, overrides: {},
    metadata: null, metadataInfo: null, record: null, deps: { raster }, ...over,
  };
}

const names = (dir: FakeDir) => [...dir.children.keys()].sort();
const recordOf = (dir: FakeDir) => parseExportRecord(JSON.parse((dir.children.get("export.json") as FakeFile).text)) as ExportRecord;

describe("exporting into a folder at Windows' path limit", () => {
  it("the user's row: an upload name the folder cannot hold is cut at a whole word and the package commits", async () => {
    const { root, exportDir } = pairRoot(115);
    const result = await runExport(args(root, { uploadName: LONG }));
    expect(result.error).toBeNull();
    expect(result.status).toBe("processed");
    expect(names(exportDir)).toEqual([`${FITTED}.jpg`, `${FITTED}.svg`, "export.json"]); // and nothing temporary left
    expect(result.outputs.svg).toBe(`${FITTED}.svg`);
    expect(recordOf(exportDir).uploadName).toBe(FITTED);
    expect(recordOf(exportDir).workName).toBe(WORK);
    expect(result.shortenedFrom).toBe(LONG); // said, never silent
  });

  it("the very first export (no export folder yet) fits the name when the commit makes the folder", async () => {
    const { root, pair } = pairRoot(115, false);
    const result = await runExport(args(root, { uploadName: LONG }));
    expect(result.status).toBe("processed");
    const made = pair.children.get("export") as FakeDir;
    expect(names(made)).toEqual([`${FITTED}.jpg`, `${FITTED}.svg`, "export.json"]);
    expect(recordOf(made).uploadName).toBe(FITTED);
    expect(result.shortenedFrom).toBe(LONG);
  });

  it("a first export that is cancelled still creates nothing", async () => {
    const { root, pair } = pairRoot(115, false);
    const stop = new AbortController();
    stop.abort();
    const result = await runExport(args(root, { uploadName: LONG, signal: stop.signal }));
    expect(result.status).toBe("cancelled");
    expect(pair.children.has("export")).toBe(false);
  });

  it("a name that fits is not touched and nothing is reported", async () => {
    const { root, exportDir } = pairRoot(200);
    const result = await runExport(args(root, { uploadName: LONG }));
    expect(result.status).toBe("processed");
    expect(names(exportDir)).toEqual([`${LONG}.jpg`, `${LONG}.svg`, "export.json"]);
    expect(result.shortenedFrom).toBeUndefined();
  });

  it("a name that only just fits can be exported: the commit needs no more room than the file's own twin", async () => {
    const just = "Simple_hand_drawn_blue_binoculars_for_distant_observation"; // 57; `<name>.jpeg.crswap` is 69
    const { root, exportDir } = pairRoot(69);
    const result = await runExport(args(root, { uploadName: just }));
    expect(result.error).toBeNull();
    expect(result.status).toBe("processed");
    expect(names(exportDir)).toEqual([`${just}.jpg`, `${just}.svg`, "export.json"]);
    // and again, over the committed package (a re-export after a settings change)
    const again = await runExport(args(root, { uploadName: just, record: recordOf(exportDir), settings: { ...DEFAULT_UPLOAD_SETTINGS, paddingPct: 4 } }));
    expect(again.status).toBe("processed");
    expect(names(exportDir)).toEqual([`${just}.jpg`, `${just}.svg`, "export.json"]);
  });

  it("a folder too deep for the working name: the name is shortened at a word, the export still commits", async () => {
    const { root, exportDir } = pairRoot(37); // `download-icon-06_03_v3_colored_wiggle_v1.jpeg.crswap` is 52
    const result = await runExport(args(root));
    expect(result.status).toBe("processed");
    expect(names(exportDir)).toEqual(["download_icon_06_03_v3.jpg", "download_icon_06_03_v3.svg", "export.json"]);
    expect(result.shortenedFrom).toBe(WORK);
  });

  it("when no name can be written the row says why — never the browser's \"could not be found\" — and nothing empty is left", async () => {
    const { root, exportDir } = pairRoot(12);
    const result = await runExport(args(root, { uploadName: LONG }));
    expect(result.status).toBe("failed");
    expect(result.error?.detail).toMatch(/cannot be written here/);
    expect(result.error?.detail).toMatch(/260/);
    expect(result.error?.detail).not.toContain(GONE);
    expect(names(exportDir)).toEqual([]);
  });

  it("a write refused for another reason keeps its own message", async () => {
    const { root, exportDir } = pairRoot(200);
    const make = exportDir.getFileHandle.bind(exportDir);
    exportDir.getFileHandle = async (n: string, opts?: { create?: boolean }) => {
      const file = await make(n, opts);
      if (n.endsWith(".jpg")) file.createWritable = async () => { throw refusal("the file is open in another program", "NoModificationAllowedError"); };
      return file;
    };
    const result = await runExport(args(root, { uploadName: "binoculars" }));
    expect(result.status).toBe("failed");
    expect(result.error?.detail).toBe("the file is open in another program");
    expect(names(exportDir)).not.toContain("binoculars.jpg"); // the empty file the refused write made is gone
  });
});
