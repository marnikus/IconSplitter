// countfs.ts — a synthetic icon library on the in-memory folder fakes that COUNTS
// every folder / file operation a scan makes (2026-12-01, scan speed). The
// browser's File System Access calls each cross a process boundary, so their
// number is what a scan costs; the shape below follows the user's real library
// (per icon: source PNG, AI PNG, six style PNGs, SVG, pair file, index file, an
// export folder; one icon in four also has a usage file).
import { serializePairMeta } from "../../src/lib/pairmeta";
import { FakeDir, FakeFile } from "./fakefs";
import { pairFile } from "./pairfile";
import { svgVersion } from "./svgpair";

export interface OpCounts { list: number; dir: number; file: number; stat: number }

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';

class CountDir extends FakeDir {
  constructor(name: string, private readonly ops: OpCounts) { super(name); }
  override async getDirectoryHandle(n: string, opts?: { create?: boolean }): Promise<FakeDir> { this.ops.dir += 1; return super.getDirectoryHandle(n, opts); }
  override async getFileHandle(n: string, opts?: { create?: boolean }): Promise<FakeFile> { this.ops.file += 1; return super.getFileHandle(n, opts); }
  override async *entries(): AsyncIterableIterator<[string, FakeDir | FakeFile]> { this.ops.list += 1; yield* super.entries(); }
}

class CountFile extends FakeFile {
  constructor(name: string, text: string, private readonly ops: OpCounts) { super(name, text.length, 3000, text); }
  override async getFile(): Promise<File> { this.ops.stat += 1; return super.getFile(); }
}

export const totalOps = (o: OpCounts): number => o.list + o.dir + o.file + o.stat;

/** `icons` approved icons under `<root>/_split_output/day/<icon>/`. */
export function countedLibrary(icons: number): { root: FakeDir; ops: OpCounts; reset: () => void } {
  const ops: OpCounts = { list: 0, dir: 0, file: 0, stat: 0 };
  const dir = (name: string) => new CountDir(name, ops);
  const put = (d: FakeDir, name: string, text = "x") => d.children.set(name, new CountFile(name, text, ops));
  const root = dir("lib"), out = dir("_split_output"), day = dir("day");
  root.children.set("_split_output", out);
  out.children.set("day", day);
  for (let i = 0; i < icons; i += 1) {
    const stem = `icon${i}`, rel = `_split_output/day/${stem}`, d = dir(stem);
    day.children.set(stem, d);
    put(d, `${stem}.png`);
    put(d, `${stem}_AI.png`);
    for (let k = 0; k < 6; k += 1) put(d, `${stem}_AI_style_${k}.png`);
    put(d, `${stem}_AI.svg`, SVG);
    put(d, `${stem}_AI.svg.json`, serializePairMeta(pairFile(rel, `${stem}_AI.png`, { versions: [svgVersion(`${rel}/${stem}_AI.svg`, { version: 1, review: "approved" })] })));
    put(d, `${stem}_AI.svg.index.json`, "{}");
    if (i % 4 === 0) put(d, `${stem}_AI.svg.usage.json`, "{}");
    const exp = dir("export");
    d.children.set("export", exp);
    put(exp, "export.json", "{}");
  }
  return { root, ops, reset: () => { ops.list = 0; ops.dir = 0; ops.file = 0; ops.stat = 0; } };
}
