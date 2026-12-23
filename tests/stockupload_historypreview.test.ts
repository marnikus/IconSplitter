import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { combineRoots } from "../src/lib/combinedroot";
import { clearKnownRoots, rememberKnownRoot } from "../src/lib/knownroots";
import { createPackageRoot } from "../src/library/packageroot";
import { loadHistoryPreviewUrl } from "../src/stockupload/historypreview";
import { BinDir, BinFile } from "./helpers/binfakefs";

const ROOT_PATH = "F:\\Stocks\\Icons";

function batch() {
  return {
    id: "run-1", stockId: "shutterstock", stockName: "Shutterstock",
    uploadedAt: "2026-11-08T10:00:00.000Z", uploadedCount: 1, failedCount: 0,
    cancelled: false, rootPath: ROOT_PATH,
    files: [],
  };
}

describe("stock upload history previews", () => {
  let createObjectUrl: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    clearKnownRoots();
    createObjectUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:history-preview");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearKnownRoots();
  });

  it.each([["JPG", "image/jpeg"], ["JPEG", "image/jpeg"], ["PNG", "image/png"]] as const)(
    "uses a same-folder .%s sibling image for an EPS history file",
    async (extension, mime) => {
      const root = new BinDir("icons");
      const folder = new BinDir("export");
      root.children.set("export", folder);
      folder.children.set("star_icon.eps", new BinFile("star_icon.eps", "%!PS-Adobe EPS"));
      folder.children.set(`star_icon.${extension}`, new BinFile(`star_icon.${extension}`, new Uint8Array([1, 2, 3])));
      rememberKnownRoot(root, ROOT_PATH);

      const url = await loadHistoryPreviewUrl(root, batch(), {
        itemId: "item-star", fileName: "star_icon.eps", format: "eps",
        relPath: "export/star_icon.eps", fullPath: `${ROOT_PATH}\\export\\star_icon.eps`,
      });

      expect(url).toBe("blob:history-preview");
      expect(createObjectUrl).toHaveBeenCalledTimes(1);
      expect(createObjectUrl.mock.calls[0][0].type).toBe(mime);
    },
  );

  it("keeps unsupported or missing EPS sibling previews unavailable", async () => {
    const root = new BinDir("icons");
    const folder = new BinDir("export");
    root.children.set("export", folder);
    folder.children.set("star_icon.eps", new BinFile("star_icon.eps", "%!PS-Adobe EPS"));
    folder.children.set("other.jpg", new BinFile("other.jpg", new Uint8Array([1, 2, 3])));
    rememberKnownRoot(root, ROOT_PATH);

    await expect(loadHistoryPreviewUrl(root, batch(), {
      itemId: "item-star", fileName: "star_icon.eps", format: "eps",
      relPath: "export/star_icon.eps", fullPath: `${ROOT_PATH}\\export\\star_icon.eps`,
    })).resolves.toBeNull();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  /** A project folder with `<sub>/star/export/star_icon.*`. */
  const project = (name: string, sub: string, files: Record<string, string>) => {
    const root = new BinDir(name), top = new BinDir(sub), star = new BinDir("star"), out = new BinDir("export");
    root.children.set(sub, top); top.children.set("star", star); star.children.set("export", out);
    for (const [file, text] of Object.entries(files)) out.children.set(file, new BinFile(file, text));
    return { root, top };
  };
  const eps = (relPath: string, fullPath: string | null = null) => ({ itemId: "star", fileName: "star_icon.eps", format: "eps" as const, relPath, fullPath });
  const shown = async () => (createObjectUrl.mock.calls[0][0] as Blob).text();

  it("finds the picture of a run saved without a folder path: several folders were open together", async () => {
    const one = project("process_6", "_split_output", { "star_icon.eps": "%!PS", "star_icon.png": "the png" });
    const both = await combineRoots(project("process_7", "_sheets", { "other.eps": "%!PS" }).root, one.root);
    expect(await loadHistoryPreviewUrl(both, { ...batch(), rootPath: "" }, eps("_split_output/star/export/star_icon.eps"))).toBe("blob:history-preview");
    expect(await shown()).toBe("the png");
  });

  it("finds a run of a folder that is now open through its parent, or as one of several", async () => {
    const { root } = project("process_6", "_split_output", { "star_icon.eps": "%!PS", "star_icon.jpg": "the jpg" });
    rememberKnownRoot(root, "F:\\Stocks\\process_6");
    const saved = { ...batch(), rootPath: "F:\\Stocks\\process_6\\_split_output" };
    const file = eps("star/export/star_icon.eps", "F:\\Stocks\\process_6\\_split_output\\star\\export\\star_icon.eps");
    expect(await loadHistoryPreviewUrl(root, saved, file)).not.toBeNull();
    expect(await loadHistoryPreviewUrl(await combineRoots(project("process_7", "_sheets", {}).root, root), saved, file)).not.toBeNull();
    const elsewhere = { ...saved, rootPath: "F:\\Stocks\\process_60\\_split_output" };
    expect(await loadHistoryPreviewUrl(root, elsewhere, { ...file, fullPath: "F:\\Stocks\\process_60\\_split_output\\star\\export\\star_icon.eps" })).toBeNull();
  });

  it("shows the SVG when no JPEG or PNG is there", async () => {
    const { root } = project("p", "_split_output", { "star_icon.eps": "%!PS", "Star_Icon.SVG": "<svg/>" });
    await loadHistoryPreviewUrl(root, { ...batch(), rootPath: "" }, eps("_split_output/star/export/star_icon.eps"));
    expect(createObjectUrl.mock.calls[0][0].type).toBe("image/svg+xml");
    expect(await shown()).toBe("<svg/>");
  });

  it.each([
    ["no size of its own", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 5500 3000"/>', "0 0 5500 3000", "1600", "873"],
    ["a tiny size and no viewBox", '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="64"/>', "0 0 32 64", "800", "1600"],
  ])("gives an SVG with %s a large one, so the popup is not empty or tiny", async (_what, svg, viewBox, width, height) => {
    const { root } = project("p", "_split_output", { "star_icon.eps": "%!PS", "star_icon.svg": svg });
    await loadHistoryPreviewUrl(root, { ...batch(), rootPath: "" }, eps("_split_output/star/export/star_icon.eps"));
    const top = new DOMParser().parseFromString(await shown(), "image/svg+xml").documentElement;
    expect(["viewBox", "width", "height"].map((a) => top.getAttribute(a))).toEqual([viewBox, width, height]);
  });

  it("shows the SVG of the library database in Database mode", async () => {
    const row = { id: "star", kind: "icon" as const, exportDir: "star/export", stem: "star_icon", record: {}, svgBytes: 6, epsBytes: 4, sheet: null, updatedAt: "2026-12-20T10:00:00.000Z" };
    const root = createPackageRoot([row], { files: async () => ({ svg: "<svg/>", epsBase64: "JSFQUw==" }), renderJpeg: async () => null, save: async () => true });
    await loadHistoryPreviewUrl(root, { ...batch(), rootPath: "" }, eps("star/export/star_icon.eps"));
    expect(await shown()).toBe("<svg/>");
  });
});
