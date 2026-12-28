// @vitest-environment happy-dom
// library_package_root.test.ts — the database's packages seen as a folder
// (2026-12-18, stage 4 of docs/current/sor/library-db.md; user: "do not store
// images — if images are missing the app should re-render them from the stored
// SVG and add all metadata… keep only SVG and EPS"). The Upload tab reads and
// writes everything through one folder handle; in Database mode that handle is
// this in-memory tree built from the database's package list:
//   <exportDir>/export.json   the record (written back to the database)
//   <exportDir>/<name>.svg    fetched from the database when first read
//   <exportDir>/<name>.eps    the same
//   <exportDir>/<name>.jpg    NOT stored anywhere: rendered from the SVG when
//                             first read, kept for the session only
// so the tab's own scan, previews, uploads and metadata writes work unchanged.
import { describe, expect, it, vi } from "vitest";
import { readBytesAt, readTextAt, writeFileOverwrite, probePath } from "../src/lib/fs";
import { discoverExportedItems } from "../src/lib/stockupload/discovery";
import { newExportRecord } from "../src/lib/upload/export";
import { DEFAULT_UPLOAD_SETTINGS } from "../src/lib/upload/settings";
import { createPackageRoot, PACKAGES_KEPT, type PackageIo, type PackageMemory, type PackageRow } from "../src/library/packageroot";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';
const EPS_TEXT = "%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 10 10\n";
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

function record(id: string, dir: string, stem: string) {
  const rec = newExportRecord({
    pair: { id, base: stem, suffix: "", dir },
    source: { svgPath: `${dir}/${stem}_AI.svg`, version: 1, approval: "approved", fingerprint: "10:1" },
    settings: { defaults: DEFAULT_UPLOAD_SETTINGS, overrides: {}, effective: DEFAULT_UPLOAD_SETTINGS, fingerprint: "f" },
    svgo: { enabled: true, version: "3", config: "default", beforeBytes: 10, afterBytes: 10, beforeHash: "0", afterHash: "0" },
    epsEnabled: true, now: "2026-10-27T10:00:00.000Z",
  });
  rec.stage = "committed";
  rec.status = "processed";
  rec.timestamps.committedAt = "2026-10-27T10:01:00.000Z";
  rec.outputs = {
    svg: { path: `${dir}/export/${stem}.svg`, bytes: SVG.length, hash: "sha256:s" },
    jpg: { path: `${dir}/export/${stem}.jpg`, bytes: 5000, hash: "sha256:j" },
    eps: { path: `${dir}/export/${stem}.eps`, bytes: EPS_TEXT.length, hash: "sha256:e" },
  };
  return rec;
}
const row = (id: string, dir: string, stem: string): PackageRow => ({
  id, kind: "icon", exportDir: `${dir}/export`, stem, record: record(id, dir, stem), svgBytes: SVG.length, epsBytes: EPS_TEXT.length, sheet: null, updatedAt: "2026-12-18T10:00:00.000Z",
});
function io(): PackageIo & { saved: Array<Record<string, unknown>> } {
  const saved: Array<Record<string, unknown>> = [];
  return {
    saved,
    files: vi.fn(async () => ({ svg: SVG, epsBase64: btoa(EPS_TEXT) })),
    renderJpeg: vi.fn(async () => JPG),
    save: vi.fn(async (pkg) => { saved.push(pkg as unknown as Record<string, unknown>); return true; }),
  };
}

describe("the database's packages as a folder", () => {
  it("the Upload tab's own scan lists them with their three files — reading nothing from the database for it", async () => {
    const d = io();
    const root = createPackageRoot([row("item-a", "day/apple", "apple_stock"), row("item-b", "day/bread", "bread_stock")], d);
    const found = await discoverExportedItems(root);
    expect(found.items.map((it) => [it.id, it.exportDir])).toEqual([["item-a", "day/apple/export"], ["item-b", "day/bread/export"]]);
    expect(found.items[0].files).toMatchObject({
      svg: { relPath: "day/apple/export/apple_stock.svg", bytes: SVG.length, ext: "svg" },
      eps: { relPath: "day/apple/export/apple_stock.eps", ext: "eps" },
      raster: { relPath: "day/apple/export/apple_stock.jpg", ext: "jpg" },
    });
    expect(found.audit.missingRecordedFiles).toBe(0);
    expect(d.files).not.toHaveBeenCalled();
    expect(d.renderJpeg).not.toHaveBeenCalled();
  });

  it("the SVG and EPS come from the database once; the JPG is rendered from the SVG when first read and never saved", async () => {
    const d = io();
    const root = createPackageRoot([row("item-a", "day/apple", "apple_stock")], d);
    expect(await readTextAt(root, "day/apple/export/apple_stock.svg")).toBe(SVG);
    expect(new TextDecoder().decode((await readBytesAt(root, "day/apple/export/apple_stock.eps"))!)).toBe(EPS_TEXT);
    expect(d.files).toHaveBeenCalledTimes(1);
    expect([...(await readBytesAt(root, "day/apple/export/apple_stock.jpg"))!]).toEqual([...JPG]);
    await readBytesAt(root, "day/apple/export/apple_stock.jpg");
    expect(d.renderJpeg).toHaveBeenCalledTimes(1);
    expect((d.renderJpeg as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe(SVG);
    expect(d.saved).toEqual([]); // reading stores nothing
  });

  it("a rewritten export.json goes to the database with the package's files, and the next scan shows it", async () => {
    const d = io();
    const root = createPackageRoot([row("item-a", "day/apple", "apple_stock")], d);
    const dir = (await probePath(root, "day/apple/export"))!;
    const rec = JSON.parse((await readTextAt(root, "day/apple/export/export.json"))!) as { uploadName?: string };
    rec.uploadName = "red-apple";
    await writeFileOverwrite(dir, "export.json", new Blob([JSON.stringify(rec)]));
    expect(d.saved).toHaveLength(1);
    expect(d.saved[0]).toMatchObject({ id: "item-a", kind: "icon", exportDir: "day/apple/export", stem: "apple_stock", svg: SVG, epsBase64: btoa(EPS_TEXT) });
    expect((d.saved[0].record as { uploadName: string }).uploadName).toBe("red-apple");
    expect(Object.keys(d.saved[0]).some((k) => /jpg|image/i.test(k))).toBe(false);
    expect((await discoverExportedItems(root)).items[0].record.uploadName).toBe("red-apple");
  });

  it("a rewritten SVG is saved and the JPG is rendered again from it; a written JPG stays in memory only", async () => {
    const d = io();
    const root = createPackageRoot([row("item-a", "day/apple", "apple_stock")], d);
    const dir = (await probePath(root, "day/apple/export"))!;
    await readBytesAt(root, "day/apple/export/apple_stock.jpg");
    const next = SVG.replace("M3 3", "M5 5");
    await writeFileOverwrite(dir, "apple_stock.svg", new Blob([next]));
    expect(d.saved.at(-1)).toMatchObject({ svg: next });
    await readBytesAt(root, "day/apple/export/apple_stock.jpg");
    expect((d.renderJpeg as ReturnType<typeof vi.fn>).mock.calls.at(-1)![0]).toBe(next);
    const n = d.saved.length;
    await writeFileOverwrite(dir, "apple_stock.jpg", new Blob([new Uint8Array([9, 9, 9])]));
    expect([...(await readBytesAt(root, "day/apple/export/apple_stock.jpg"))!]).toEqual([9, 9, 9]);
    expect(d.saved).toHaveLength(n);
  });

  it("temporary files can be written, read back and removed beside the package", async () => {
    const root = createPackageRoot([row("item-a", "day/apple", "apple_stock")], io());
    const dir = (await probePath(root, "day/apple/export"))!;
    await writeFileOverwrite(dir, "apple_stock.svg.tmp", new Blob(["draft"]));
    expect(await readTextAt(root, "day/apple/export/apple_stock.svg.tmp")).toBe("draft");
    await dir.removeEntry?.("apple_stock.svg.tmp");
    expect(await readTextAt(root, "day/apple/export/apple_stock.svg.tmp").catch(() => null)).toBeNull();
  });

  it("icons that lie in one folder are all listed, each with its own record", async () => {
    const root = createPackageRoot([row("apple", "food", "apple_stock"), row("bread", "food", "bread_stock")], io());
    const found = await discoverExportedItems(root);
    expect(found.items.map((i) => [i.id, i.stem]).sort()).toEqual([["apple", "apple_stock"], ["bread", "bread_stock"]]);
  });

  it("a sheet package has its sheet.json beside its export folder", async () => {
    const sheet = { ...row("art-1", "_artboard_sheets/plain/artboard_01", "sheet_one"), kind: "sheet" as const, sheet: { icons: [{ id: "apple" }] } };
    const root = createPackageRoot([sheet], io());
    expect(JSON.parse((await readTextAt(root, "_artboard_sheets/plain/artboard_01/sheet.json"))!)).toEqual({ icons: [{ id: "apple" }] });
  });
});

// 2026-12-28: after one sheet was saved the Upload tab fetched and drew the pictures of all rows it had shown again; the changed one came last
describe("the folder made again after a change", () => {
  const jpgOf = (root: ReturnType<typeof createPackageRoot>, dir: string, stem: string) => readBytesAt(root, `${dir}/export/${stem}.jpg`);
  it("only what changed in the database is read and drawn again", async () => {
    const d = io(), memory: PackageMemory = new Map(), rows = [row("item-a", "day/apple", "apple_stock"), row("item-b", "day/bread", "bread_stock")];
    const first = createPackageRoot(rows, d, memory);
    await jpgOf(first, "day/apple", "apple_stock"); await jpgOf(first, "day/bread", "bread_stock");
    expect([vi.mocked(d.files).mock.calls.length, vi.mocked(d.renderJpeg).mock.calls.length]).toEqual([2, 2]);
    const again = createPackageRoot([rows[0], { ...rows[1], updatedAt: "2026-12-28T10:00:00.000Z" }], d, memory);
    expect(await jpgOf(again, "day/apple", "apple_stock")).toEqual(JPG); await jpgOf(again, "day/bread", "bread_stock");
    expect(vi.mocked(d.files).mock.calls.map(([id]) => id)).toEqual(["item-a", "item-b", "item-b"]);
    expect(vi.mocked(d.renderJpeg)).toHaveBeenCalledTimes(3);
  });
  it("what was written here in between is not covered by an older reading", async () => {
    const d = io(), memory: PackageMemory = new Map(), one = row("item-a", "day/apple", "apple_stock"), root = createPackageRoot([one], d, memory);
    await jpgOf(root, "day/apple", "apple_stock");
    await writeFileOverwrite((await probePath(root, "day/apple/export"))!, "apple_stock.svg", new Blob(["<svg>new</svg>"]));
    await jpgOf(root, "day/apple", "apple_stock");
    expect(vi.mocked(d.renderJpeg)).toHaveBeenCalledTimes(2);
    vi.mocked(d.files).mockResolvedValue({ svg: "<svg>new</svg>", epsBase64: null });
    const again = createPackageRoot([{ ...one, updatedAt: "2026-12-28T10:00:00.000Z", svgBytes: 14 }], d, memory);
    expect(await readTextAt(again, "day/apple/export/apple_stock.svg")).toBe("<svg>new</svg>");
  });
  it("a reading that failed is tried again, and only the last ones are kept", async () => {
    const d = io(), memory: PackageMemory = new Map(), rows = Array.from({ length: PACKAGES_KEPT + 5 }, (_, i) => row(`item-${i}`, `day/i${i}`, `i${i}_stock`));
    vi.mocked(d.files).mockResolvedValueOnce(null);
    const root = createPackageRoot(rows, d, memory);
    await jpgOf(root, "day/i0", "i0_stock"); expect(memory.size).toBe(0);
    for (let i = 1; i < rows.length; i++) await jpgOf(root, `day/i${i}`, `i${i}_stock`);
    expect([memory.size, memory.has("item-1"), memory.has(`item-${rows.length - 1}`)]).toEqual([PACKAGES_KEPT, false, true]);
  });
});
