// @vitest-environment node
// name_marker.test.ts — `_0B` instead of `_AI` in every name the app makes (2026-12-26, docs/current/sor/topics/name-marker.md;
// user: "do not use _AI suffix in name in whole APP any more, replace it in whole pipeline to _0B"). Files that carry `_AI`
// already are read as before, and never get a second file beside them.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { processItems, type BatchItem, type ProcessDeps } from "../src/batch/process";
import { ownerOf, prefixesOf } from "../src/lib/foldernames";
import { NAME_MARK, olderPath, parseAiName, splitFolderName, splitImageName } from "../src/lib/naming";
import { planBatch } from "../src/lib/output";
import { metaPathFor, withReview } from "../src/lib/pairmeta";
import { pairEntries, pairId, problemsOf } from "../src/lib/pairing";
import { readDirTree } from "../src/lib/fs";
import { walkTree } from "../src/lib/scan";
import { assetsFromRows, profilesOf, scoreOf } from "../src/lib/svgBuilder/assets";
import { svgFileName, svgStem } from "../src/lib/svgfile";
import { stemOf, trimArtifactStem } from "../src/lib/upload/export";
import { writeDecisions } from "../src/selection/offline";
import { loadMetaAt, loadPairAt, saveMetaAt } from "../src/selection/pairstore";
import { isCanonicalAi } from "../src/svg/sourcelist";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { pairFile } from "./helpers/pairfile";

vi.mock("../src/batch/store", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/batch/store")>(), loadHandles: vi.fn(async () => null), saveHandles: vi.fn(async () => undefined),
}));

const names = (dir: FakeDir): string[] => [...dir.children].flatMap(([name, node]) => (node instanceof FakeDir ? names(node).map((n) => `${name}/${n}`) : [name])).sort();

describe("a name with the marker", () => {
  it("is read with the new marker and with the old one, and both are the same icon", () => {
    for (const mark of ["_0B", "_AI"]) {
      expect(parseAiName(`fog${mark}.png`)).toEqual({ base: "fog", suffix: "", ext: ".png" });
      expect(parseAiName(`icon-bunny${mark}_9_01.png`)).toEqual({ base: "icon-bunny", suffix: "_9_01", ext: ".png" });
      expect(isCanonicalAi(`fog${mark}_02.png`)).toBe(true);
      expect(parseAiName(`fog${mark}_x.png`)).toBeNull();
    }
    expect(parseAiName("fog-0B.png")).toBeNull();
    expect(NAME_MARK).toBe("_0B");
  });

  it("gives the split folder and its images the new marker, also when the sheet still carries the old one", () => {
    expect(["fog_AI.png", "fog_AI_7.png", "Logo_ai.JPG", "fog_0B.png", "fog_0B_7.png", "plain.png"].map(splitFolderName))
      .toEqual(["fog_0B", "fog_0B_7", "Logo_0B", "fog_0B", "fog_0B_7", "plain"]);
    expect(splitImageName(splitFolderName("fog_AI.png"), 4)).toBe("fog_0B_04.png");
  });

  it("leaves nothing of either marker in the exported name; the numbers stay", () => {
    expect(["fog_0B.svg", "fog_0B_v2.svg", "fog_0B_7_04.svg", "fog_AI_7_04.svg", "fog_0B_x.svg"].map(stemOf)).toEqual(["fog", "fog_v2", "fog_7_04", "fog_7_04", "fog_0B_x"]);
    expect(trimArtifactStem("chat_bot_2_0B")).toBe("chat_bot_2");
    // an icon in another style: 1,506 of the user's icons are named like this, and were exported with the marker unless they had a title name
    expect(["download-icon-06_AI_03_v3_colored_wiggle_v2", "download-icon-06_AI_03_colored_wiggle_v2", "fog_0B_03_v3_colored_wiggle"].map(trimArtifactStem))
      .toEqual(["download-icon-06_03_v3_colored_wiggle_v2", "download-icon-06_03_colored_wiggle_v2", "fog_03_v3_colored_wiggle"]);
  });

  it("a file in the folder belongs to its icon under both markers", () => {
    const self = { stem: "fog_0B_01", base: "fog" };
    expect(prefixesOf(self)).toEqual(expect.arrayContaining(["fog_0b_01", "fog_0b", "fog_ai", "fog"]));
    expect([ownerOf("fog_0B.svg", self, []), ownerOf("fog_AI.svg", self, [])]).toEqual(["self", "self"]);
  });

  it("the path from before is known for a marked name only", () => {
    expect(olderPath("a_0B/split_01/fog_0B_01.svg.json")).toBe("a_0B/split_01/fog_AI_01.svg.json");
    expect([olderPath("a/fog_AI.svg.json"), olderPath("a/fog.svg.json"), olderPath("a_0B/fog.svg.json")]).toEqual([null, null, null]);
  });
});

describe("the pipeline from a sheet on", () => {
  it("a sheet named _AI is split into _0B folders and images; everything made from them carries _0B", async () => {
    const dest = new FakeDir("out"), sheet = new FakeFile("fog_AI.png", 3, 1000, "png"), ref = new FakeFile("fog.png", 3, 900, "ref");
    const items = [{ source: { relPath: "fog_AI.png", name: "fog_AI.png", relDir: "", refRelPath: "fog.png" }, file: sheet, refFile: ref }] as unknown as BatchItem[];
    const deps = { dest, split: {}, splitImage: async () => [new Blob(["1"]), new Blob(["2"])], now: new Date(2026, 11, 26) } as unknown as ProcessDeps;
    const report = await processItems(items, deps);
    expect(report.results[0]).toMatchObject({ outcome: "processed", folder: "fog_0B", outRel: "2026-12/2026-12-26/fog_0B", refCopied: true });
    expect(names(dest).map((n) => n.replace("2026-12/2026-12-26/", ""))).toEqual(["fog_0B/split_01/fog.png", "fog_0B/split_01/fog_0B_01.png", "fog_0B/split_02/fog.png", "fog_0B/split_02/fog_0B_02.png"]);

    const pairs = pairEntries(walkTree(await readDirTree(dest as never, []), []));
    expect(pairs.map((p) => [p.ai?.relPath.split("/").pop(), p.source !== null, metaPathFor(p).split("/").pop()])).toEqual([["fog_0B_01.png", true, "fog_0B_01.svg.json"], ["fog_0B_02.png", true, "fog_0B_02.svg.json"]]);
    expect([1, 2].map((v) => svgFileName(svgStem("fog_0B_01.png"), v))).toEqual(["fog_0B_01.svg", "fog_0B_01_v2.svg"]);
  });

  it("an icon has one identity whichever marker its file carries; with both in one folder the new one is shown, once", () => {
    const at = (name: string) => ({ relPath: `a/${name}`, name, dirPath: "a", size: 3, mtime: 1, error: null });
    const [old] = pairEntries([at("fog_AI_01.png")]), both = pairEntries([at("fog_AI_01.png"), at("fog_0B_01.png")]);
    expect(old.pairId).toBe(pairId("a", "fog", "_01"));
    expect(both.map((p) => [p.pairId, p.ai?.relPath])).toEqual([[old.pairId, "a/fog_0B_01.png"]]);
    const [alone] = pairEntries([at("fog.png")]);
    expect([metaPathFor(alone), problemsOf(alone)[0].reason]).toEqual(["a/fog_0B.svg.json", "no AI result (fog_0B.png) beside a/fog.png"]);
  });
});

describe("a folder renamed from _AI to _0B", () => {
  const DIR = "2026-11/2026-11-01/asset 1/download-icon-06_AI/split_03";

  it("keeps the id of every icon in it: artboards, badges and the upload history find it by that", () => {
    expect(pairId(DIR, "download-icon-06", "_03")).toBe("pair_024ff7dc"); // the user's own icon, as its database has it
    for (const dir of [DIR, "a/fog_AI", "a/fog_AI_7/split_01", "a/fog_AI_v02/split_01", "fog_AI/x_AI"]) {
      expect(pairId(dir.split("_AI").join("_0B"), "fog", "_03")).toBe(pairId(dir, "fog", "_03"));
    }
  });

  it("a picture with the marker inside its name keeps its id too; a word that begins like the marker is none", () => {
    expect(pairId("a/fog_0B/_colored_wiggle", "fog_0B_01_colored_wiggle_02", "")).toBe(pairId("a/fog_AI/_colored_wiggle", "fog_AI_01_colored_wiggle_02", ""));
    expect(pairId("a/fog_0Bar", "fog", "")).not.toBe(pairId("a/fog_AIar", "fog", ""));
  });

  it("a new split beside an old folder of the same sheet gets the next number: two folders never share ids", () => {
    const sheet = { relPath: "fog_AI.png", name: "fog_AI.png", relDir: "", refRelPath: null };
    const folder = (there: string[]) => planBatch([sheet], () => there, new Date(2026, 11, 26)).items[0].folder;
    expect([folder([]), folder(["fog_AI"]), folder(["fog_0B"]), folder(["fog_AI", "fog_AI_v02"]), folder(["fog_AI", "fog_0B_v02"])])
      .toEqual(["fog_0B", "fog_0B_v02", "fog_0B_v02", "fog_0B_v03", "fog_0B_v03"]);
  });

  it("the builder makes no search word of the marker, and a folder's own profile still fits its icons", () => {
    const row = (dir: string) => ({ id: "p", base: "fog", suffix: "_01", dirPath: `2026-11/2026-11-01/${dir}/split_01`, version: 1, svgPath: "x.svg", svgName: "x.svg", fingerprint: "", aiPath: "", metaPath: "" });
    for (const dir of ["fog-lamp_AI", "fog-lamp_0B"]) {
      const [asset] = assetsFromRows([row(dir)] as never);
      expect([asset.category, asset.tags]).toEqual([dir, ["approved", "2026", "11", "01", "fog", "lamp"]]);
      expect(scoreOf(asset, profilesOf([asset])[0])).toBe(1);
    }
  });
});

describe("a pair file from before", () => {
  const library = async (name: string): Promise<FakeDir> => {
    const root = new FakeDir("root"), a = new FakeDir("a");
    root.children.set("a", a);
    a.children.set("fog.png", new FakeFile("fog.png", 3, 900, "ref"));
    if (name !== "") await saveMetaAt(root as never, `a/${name}`, withReview(pairFile("a", "fog_AI.png"), "approved"));
    return root;
  };

  it("is found when the name was built from the icon, and stays the one file", async () => {
    const old = await library("fog_AI.svg.json"), read = await loadPairAt(old as never, "a/fog_0B.svg.json");
    expect([read.path, read.meta?.review]).toEqual(["a/fog_AI.svg.json", "approved"]);
    const now = await library("fog_0B.svg.json");
    expect((await loadPairAt(now as never, "a/fog_0B.svg.json")).path).toBe("a/fog_0B.svg.json");
    expect(await loadPairAt((await library("")) as never, "a/fog_0B.svg.json")).toMatchObject({ path: "a/fog_0B.svg.json", missing: true });
  });

  it("a decision about an original without a result goes into the file it has; without one a _0B file is made", async () => {
    const rec = { pair_id: pairId("a", "fog", ""), source: "a/fog.png", ai_result: null, decision: "declined" as const, reviewed_at: "2026-12-26T18:00:00.000Z" };
    const old = await library("fog_AI.svg.json"), fresh = await library("");
    for (const root of [old, fresh]) await writeDecisions([root as never], [rec.pair_id], { recs: [rec] } as never);
    expect([names(old), names(fresh)]).toEqual([["a/fog.png", "a/fog_AI.svg.json"], ["a/fog.png", "a/fog_0B.svg.json"]]);
    expect((await loadMetaAt(old as never, "a/fog_AI.svg.json")).meta?.decision).toBe("declined");
  });
});

describe("the app's own source", () => {
  it("writes _AI in no name and no text; only naming.ts knows the old marker", () => {
    const files = readdirSync(join(__dirname, "../src"), { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
    const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").split(/\r?\n/).filter((line) => !/^\s*\/\//.test(line)).map((line) => line.replace(/\s\/\/ .*$/, ""));
    const hits = files.flatMap((f) => code(readFileSync(join(__dirname, "../src", f), "utf8")).filter((line) => /_AI(?![A-Za-z])/.test(line)).map((line) => `${f.split("\\").join("/")}: ${line.trim()}`));
    expect(hits.filter((h) => !h.startsWith("lib/naming.ts"))).toEqual([]);
  });
});

