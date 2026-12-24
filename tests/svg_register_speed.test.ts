// svg_register_speed.test.ts — the base icon's two register passes work like
// "Register styles" (2026-12-24, user: "registering style with all icons works
// well and quick but the base icon registering is still slow … can reuse code
// from more modern"). They read one folder after another, walked every path from
// the root for each file and redrew the whole list after each pair; now they run
// through the styles pass's own engine: many folders at once, each folder found
// and listed once, the list redrawn once. What a pass WRITES is unchanged
// (svg_register_existing_ui, svg_register_images_ui).
import { installSvgPanelHooks } from "./helpers/svgpanel";
import { describe, expect, it } from "vitest";
import { parsePairMeta } from "../src/lib/pairmeta";
import { runRegisterFor } from "../src/svg/registerexisting";
import { runRegisterImagesFor } from "../src/svg/registerimages";
import { cancelRegister, registerSlot } from "../src/svg/registerprogress";
import { REGISTER_CONCURRENCY } from "../src/svg/registerpool";
import { toRow } from "../src/svg/rowmodel";
import type { SvgRefs, SvgRow } from "../src/svg/types";
import { svgSource } from "./helpers/svgpair";
import { FakeDir, FakeFile } from "./helpers/fakefs";

installSvgPanelHooks();

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M2 2h20v20H2z"/></svg>`;
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

/** What the passes did to the drive. */
interface Counters { listing: number; most: number; listed: Map<string, number>; opened: number; bytes: number }
const counters = (): Counters => ({ listing: 0, most: 0, listed: new Map(), opened: 0, bytes: 0 });

/** A folder whose listing takes a moment, as a real drive's does. */
class SlowDir extends FakeDir {
  constructor(name: string, private n: Counters, private at: string, public broken = false) { super(name); }
  async *entries(): AsyncIterableIterator<[string, FakeDir | FakeFile]> {
    this.n.listed.set(this.at, (this.n.listed.get(this.at) ?? 0) + 1);
    this.n.listing += 1;
    this.n.most = Math.max(this.n.most, this.n.listing);
    await new Promise((r) => setTimeout(r, 2));
    this.n.listing -= 1;
    if (this.broken) throw new DOMException("the folder cannot be read", "NotReadableError");
    yield* super.entries();
  }
  async getDirectoryHandle(n: string, opts?: { create?: boolean }): Promise<FakeDir> {
    this.n.opened += 1;
    return super.getDirectoryHandle(n, opts);
  }
}

/** A PNG that counts how much of it is read. */
class CountedPng extends FakeFile {
  constructor(name: string, private n: Counters) { super(name, 5_000_000, 3200, "png"); }
  async getFile(): Promise<File> {
    const file = await new FakeFile(this.name, 1, this.mtime, "").getFile();
    const n = this.n;
    const read = (from: number, to: number) => ({ arrayBuffer: async () => { n.bytes += to - from; return PNG.slice(from, to).buffer; } });
    Object.defineProperty(file, "slice", { value: (from = 0, to = 5_000_000) => read(from, to) });
    Object.defineProperty(file, "arrayBuffer", { value: () => read(0, 5_000_000).arrayBuffer() });
    return file;
  }
}

const KINDS = [
  { kind: "existing SVGs", run: runRegisterFor, file: (stem: string) => `${stem}_v2.svg`, found: (m: ReturnType<typeof metaAt>) => m?.versions.length },
  { kind: "AI sources", run: runRegisterImagesFor, file: (stem: string) => `${stem}_v2.png`, found: (m: ReturnType<typeof metaAt>) => m?.imageVersions.length },
] as const;

/** `count` icons, each in its own split folder (or all in ONE folder when `flat`). */
function world(count: number, o: { flat?: boolean; broken?: number } = {}) {
  const n = counters();
  const root = new SlowDir("root", n, "");
  const day = new SlowDir("2026-11", n, "2026-11");
  root.children.set("2026-11", day);
  const rows: SvgRow[] = [];
  for (let i = 0; i < count; i++) {
    const stem = `icon-${String(i).padStart(2, "0")}_AI`;
    const folder = o.flat ? "all" : `split_${i}`;
    const at = `2026-11/${folder}`;
    const dir = (day.children.get(folder) as SlowDir | undefined) ?? new SlowDir(folder, n, at, o.broken === i);
    day.children.set(folder, dir);
    dir.children.set(`${stem}.png`, new CountedPng(`${stem}.png`, n));
    dir.children.set(`${stem}_v2.svg`, new FakeFile(`${stem}_v2.svg`, SVG.length, 3200, SVG));
    dir.children.set(`${stem}_v2.png`, new CountedPng(`${stem}_v2.png`, n));
    rows.push(toRow(svgSource(`pair-${i}`, { dir: at, name: `${stem}.png` }), null, false));
  }
  return { n, root, rows };
}

function panel(root: FakeDir, rows: SvgRow[]) {
  const said: { msg: string; err: boolean }[] = [];
  const refs = { root: { current: root }, metas: new Map(), abort: { current: null }, queue: { current: [] }, key: { current: null } } as unknown as SvgRefs;
  const c = {
    refs, rows, draws: 0,
    say: (msg: string, err = false) => { said.push({ msg, err }); },
    setRowsFn: (fn: (r: SvgRow[]) => SvgRow[]) => { c.draws += 1; c.rows = fn(c.rows); },
  };
  return { c, said, ids: rows.map((r) => r.source.id) };
}

function metaAt(root: FakeDir, row: SvgRow) {
  let dir: FakeDir = root;
  const parts = row.source.metaPath.split("/");
  for (const p of parts.slice(0, -1)) dir = dir.children.get(p) as FakeDir;
  const file = dir.children.get(parts[parts.length - 1]) as FakeFile | undefined;
  if (file === undefined) return null;
  const parsed = parsePairMeta(file.text);
  return parsed.ok ? parsed.meta : null;
}

describe.each(KINDS)("registering $kind is as quick as registering styles", ({ run, found }) => {
  it("reads many folders at once, finds each folder once and redraws the list ONCE", async () => {
    const { n, root, rows } = world(40);
    const { c, said, ids } = panel(root, rows);
    await run(c as never, ids);
    expect(n.most).toBe(REGISTER_CONCURRENCY);
    expect(c.draws).toBe(1);
    expect(Math.max(...n.listed.values())).toBe(1);
    expect(n.opened).toBeLessThanOrEqual(40 * 2 + 1); // each split folder, the missing version folder beside it, and their parent
    expect(rows.map((r) => found(metaAt(root, r)))).toEqual(rows.map(() => 1));
    expect(c.rows.every((r) => found(r.meta) === 1)).toBe(true);
    expect(registerSlot(c.refs).value).toMatchObject({ done: 40, total: 40, phase: "complete", registered: 40 });
    expect(said.at(-1)?.msg).toMatch(/^40 existing/);
  });

  it("lists a folder that many icons share only once, and every icon still gets its own file", async () => {
    const { n, root, rows } = world(30, { flat: true });
    const { c, ids } = panel(root, rows);
    await run(c as never, ids);
    expect(n.listed.get("2026-11/all")).toBe(1);
    expect(rows.map((r) => found(metaAt(root, r)))).toEqual(rows.map(() => 1));
  });

  it("a folder that cannot be read is said out loud and hides nobody else's files", async () => {
    const { root, rows } = world(20, { broken: 3 });
    const { c, said, ids } = panel(root, rows);
    await run(c as never, ids);
    expect(rows.filter((r) => found(metaAt(root, r)) === 1)).toHaveLength(19);
    expect(registerSlot(c.refs).value).toMatchObject({ done: 20, phase: "complete", registered: 19, skipped: 1 });
    expect(said.at(-1)?.err).toBe(true);
    expect(said.at(-1)?.msg).toContain("1 folder could not be read (icon-03_AI.png)");
  });

  it("Cancel stops before the next folder and shows what was already registered", async () => {
    const { root, rows } = world(60);
    const { c, ids } = panel(root, rows);
    const pass = run(c as never, ids);
    await new Promise((r) => setTimeout(r, 1));
    expect(cancelRegister(c.refs)).toBe(true);
    await pass;
    const written = rows.filter((r) => found(metaAt(root, r)) === 1).length;
    expect(written).toBeGreaterThan(0);
    expect(written).toBeLessThanOrEqual(REGISTER_CONCURRENCY);
    expect(c.rows.filter((r) => found(r.meta) === 1)).toHaveLength(written);
    expect(registerSlot(c.refs).value?.phase).toBe("cancelled");
  });

  it("another folder picked while it runs is never written to nor redrawn", async () => {
    const { root, rows } = world(20);
    const { c, said, ids } = panel(root, rows);
    const pass = run(c as never, ids);
    (c.refs.root as { current: unknown }).current = new FakeDir("another");
    await pass;
    expect(c.draws).toBe(0);
    expect(rows.every((r) => metaAt(root, r) === null)).toBe(true);
    expect(said.at(-1)?.err).toBe(true);
    expect(said.at(-1)?.msg).toContain("could not be saved, nothing changed there");
  });
});

it("an AI source is proved a PNG by its first bytes: the picture itself is never read", async () => {
  const { n, root, rows } = world(5);
  const { c, ids } = panel(root, rows);
  await runRegisterImagesFor(c as never, ids);
  expect(n.bytes).toBeLessThan(100);
  expect(c.rows.every((r) => r.meta?.imageVersions[0].updatedAt === new Date(3200).toISOString())).toBe(true);
});
