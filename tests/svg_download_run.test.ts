// svg_download_run.test.ts — the Generate SVG "Download" run (2026-12-05): it
// reads through a COMBINED root like through one folder, stops on Cancel before
// the next file (what was saved stays), and leaves a summary on its bar.
import { describe, expect, it } from "vitest";
import { combineRoots } from "../src/lib/combinedroot";
import { downloadDetail, downloadSlot, downloadTitle } from "../src/svg/download/downloadprogress";
import { cancelDownload, insideOpened, runDownload } from "../src/svg/download/rundownload";
import { FakeDir, FakeFile } from "./helpers/fakefs";

function folder(name: string, files: Record<string, string>): FakeDir {
  const dir = new FakeDir(name);
  const arch = new FakeDir("architecture");
  for (const [n, body] of Object.entries(files)) arch.children.set(n, new FakeFile(n, body.length, 1, body));
  dir.children.set("architecture", arch);
  return dir;
}

describe("runDownload", () => {
  it("reads files from every member of a combined root", async () => {
    const a = folder("a", { "fog_AI.svg": "<svg>fog</svg>" });
    const b = folder("b", { "court_AI.png": "png-bytes" });
    const root = await combineRoots(a, b);
    const dest = new FakeDir("out"), owner = {};
    await runDownload({ owner, root, dest, where: "D:\\out", kinds: ["svg", "ai"], items: [
      { id: "fog", svg: "architecture/fog_AI.svg", ai: "architecture/missing.png" },
      { id: "court", svg: null, ai: "architecture/court_AI.png" },
    ] });
    expect([...dest.children.keys()].sort()).toEqual(["court_AI.png", "fog_AI.svg"]);
    const bar = downloadSlot(owner).value!;
    expect(downloadTitle(bar)).toBe("Download complete");
    expect(downloadDetail(bar)).toBe("2 files saved to D:\\out · 1 could not be read or written · 1 row has no SVG yet");
  });

  it("Cancel stops before the next file; the saved one stays", async () => {
    const owner = {};
    const root = folder("r", {});
    const arch = root.children.get("architecture") as FakeDir;
    class CancelOnRead extends FakeFile {
      async getFile(): Promise<File> { cancelDownload(owner); return super.getFile(); }
    }
    arch.children.set("one.svg", new CancelOnRead("one.svg", 5, 1, "<svg/>"));
    arch.children.set("two.svg", new FakeFile("two.svg", 5, 1, "<svg/>"));
    const dest = new FakeDir("out");
    await runDownload({ owner, root, dest, where: "out", kinds: ["svg"], items: [
      { id: "1", svg: "architecture/one.svg", ai: "" }, { id: "2", svg: "architecture/two.svg", ai: "" },
    ] });
    expect([...dest.children.keys()]).toEqual(["one.svg"]);
    const bar = downloadSlot(owner).value!;
    expect(bar.status).toBe("cancelled");
    expect(downloadDetail(bar)).toBe("1 file saved to out");
  });

  it("knows a target inside the opened folder", async () => {
    const root = folder("r", {});
    expect(await insideOpened(root, root.children.get("architecture") as FakeDir)).toBe(true);
    expect(await insideOpened(root, new FakeDir("elsewhere"))).toBe(false);
  });
});
