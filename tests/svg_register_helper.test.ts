// @vitest-environment happy-dom
// svg_register_helper.test.ts — the three Register buttons work through the helper (2026-12-26; docs/current/sor/folder-saving.md).
// User: "Register icons is still slow": 883 icons took 38 s to 2 min. Each folder was listed, each SVG read and each record
// written twice by the browser, one file after another — and "Register styles" wrote all 1,726 records anew each time,
// though nothing in them had changed. What a pass registers is the same as through the browser.
import { installSvgPanelHooks } from "./helpers/svgpanel";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { MessageChannel } from "node:worker_threads";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FolderClient } from "../src/lib/diskclient";
import { serializePairMeta } from "../src/lib/pairmeta";
import { pairId } from "../src/lib/pairing";
import { runRegisterFor } from "../src/svg/registerexisting";
import { runRegisterImagesFor } from "../src/svg/registerimages";
import { registerSlot } from "../src/svg/registerprogress";
import { registerStyles, resetStylePrefs, STYLES_KEY } from "../src/svg/styles";
import { toRow } from "../src/svg/rowmodel";
import type { Discovery } from "../src/svg/sources";
import type { SvgRefs, SvgRow } from "../src/svg/types";
import { browserFolder, helperOf } from "./helpers/diskroot";
import { pairMetaFor, svgSource } from "./helpers/svgpair";

const now = vi.hoisted(() => ({ client: null as unknown, path: "" }));
vi.mock("../src/lib/diskclient", async (original) => ({ ...await original<typeof import("../src/lib/diskclient")>(), folderClient: () => now.client as FolderClient }));
vi.mock("../src/lib/knownroots", async (original) => {
  const actual = await original<typeof import("../src/lib/knownroots")>();
  return { ...actual, boundRootPathInfo: () => ({ path: now.path, exact: true }) };
});
installSvgPanelHooks();

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M2 2h20v20H2z"/></svg>`;
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const COUNT = 60;
let root: string, calls: string[], seen: ReturnType<typeof helperOf>["seen"];
const at = (rel: string) => path.join(root, rel);
const put = (rel: string, bytes: string | Uint8Array) => { mkdirSync(path.dirname(at(rel)), { recursive: true }); writeFileSync(at(rel), bytes); };

/** `COUNT` icons in their own folders, every second one with a record already; each has an SVG, an image and two styles to find. */
function world() {
  const sources = Array.from({ length: COUNT }, (_, i) => svgSource("", { dir: `day/split_${i}`, name: `icon-${i}_AI.png` }))
    .map((s) => ({ ...s, id: pairId(s.dirPath, s.base, s.suffix) })); // the id a scan gives: a record read again keeps it
  sources.forEach((s, i) => {
    for (const name of [`${s.stem}.png`, `${s.stem}_v2.png`, `_wiggle/${s.stem}_wiggle.png`, `_wiggle/${s.stem}_wiggle_01.png`, `_bold/${s.stem}_bold_01.png`]) put(`${s.dirPath}/${name}`, PNG);
    put(`${s.dirPath}/${s.stem}_v2.svg`, SVG);
    if (i % 2 === 0) put(s.metaPath, serializePairMeta(pairMetaFor(s, [])));
  });
  const metas = new Map(sources.filter((_, i) => i % 2 === 0).map((s) => [s.id, pairMetaFor(s, [])]));
  const said: string[] = [];
  const refs = { root: { current: browserFolder(root, calls) }, metas, abort: { current: null }, queue: { current: [] }, key: { current: null } } as unknown as SvgRefs;
  const c = {
    refs, rows: sources.map((s) => toRow(s, metas.get(s.id) ?? null, false)) as SvgRow[], discovery: { sources, metas: new Map() } as unknown as Discovery,
    say: (m: string) => { said.push(m); }, setRows: () => undefined, setRowsFn(fn: (r: SvgRow[]) => SvgRow[]) { this.rows = fn(this.rows); },
  };
  return { c, sources, said, ids: sources.map((s) => s.id) };
}
/** Every record under the root, without the moment it was made. */
function records(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const rel of (readdirSync(root, { recursive: true }) as string[]).filter((n) => n.endsWith(".svg.json"))) out[rel.split(path.sep).join("/")] = JSON.parse(readFileSync(at(rel), "utf8").replace(/"\d{4}-\d\d-\d\dT[\d:.]+Z"/g, '"when"'));
  return out;
}
const RUNS = {
  "existing SVGs": (t: ReturnType<typeof world>) => runRegisterFor(t.c as never, t.ids),
  "AI sources": (t: ReturnType<typeof world>) => runRegisterImagesFor(t.c as never, t.ids),
  styles: (t: ReturnType<typeof world>) => registerStyles(t.c, t.ids),
};

beforeEach(() => {
  vi.stubGlobal("MessageChannel", MessageChannel); // happy-dom has none, every browser does
  root = mkdtempSync(path.join(os.tmpdir(), "register-")); calls = [];
  const helper = helperOf(); seen = helper.seen; now.client = helper.client; now.path = root;
  localStorage.removeItem(STYLES_KEY); resetStylePrefs();
});
afterEach(() => { vi.unstubAllGlobals(); rmSync(root, { recursive: true, force: true }); });

describe.each(Object.entries(RUNS))("registering %s", (kind, run) => {
  it("lists, reads and saves through the helper in a few requests, and writes what the browser would", async () => {
    const t = world();
    await run(t);
    const got = records();
    expect(calls.filter((x) => x.startsWith("list "))).toEqual([]);
    expect(calls.filter((x) => /^(read|write) .*\.(svg|json)$/.test(x))).toEqual([]);
    expect(seen.saves.flat()).toHaveLength(kind === "styles" ? 2 * COUNT : COUNT);
    expect(seen.saves.length).toBeLessThanOrEqual(8);
    expect(registerSlot(t.c.refs).value).toMatchObject({ phase: "complete", done: COUNT, registered: kind === "styles" ? 2 * COUNT : COUNT, skipped: 0 });

    rmSync(root, { recursive: true, force: true }); mkdirSync(root);
    seen.off = true; now.client = { ...(now.client as object) };
    resetStylePrefs(); calls = [];
    await run(world()); // the same without a helper
    expect(calls.some((x) => x.startsWith("write "))).toBe(true);
    expect(got).toEqual(records());
  });
});

describe("registering styles again", () => {
  const stamps = () => Object.fromEntries((readdirSync(root, { recursive: true }) as string[]).filter((n) => n.endsWith(".svg.json")).map((n) => [n, statSync(at(n)).mtimeMs]));
  const age = () => { for (const n of Object.keys(stamps())) utimesSync(at(n), new Date(1_700_000_000_000), new Date(1_700_000_000_000)); };

  it("writes no record that did not change, and says so", async () => {
    const t = world();
    await registerStyles(t.c, t.ids);
    age(); seen.saves.length = 0; calls.length = 0;
    const before = stamps();
    await registerStyles(t.c, t.ids);
    expect(seen.saves).toEqual([]);
    expect(calls.filter((x) => x.startsWith("write "))).toEqual([]);
    expect(stamps()).toEqual(before);
    expect(t.said.at(-1)).toContain(`${COUNT} of ${COUNT} item(s)`);
    expect(t.said.at(-1)).toContain("nothing new");
    expect(registerSlot(t.c.refs).value).toMatchObject({ phase: "complete", registered: 0 });
  });

  it("a new picture of a style writes that style's record only", async () => {
    const t = world(), s = t.sources[7];
    await registerStyles(t.c, t.ids);
    seen.saves.length = 0;
    put(`${s.dirPath}/_bold/${s.stem}_bold_02.png`, PNG);
    await registerStyles(t.c, t.ids);
    expect(seen.saves).toEqual([[`${s.dirPath}/_bold/${s.stem}_bold.svg.json`]]);
    expect(existsSync(at(seen.saves[0][0]))).toBe(true);
    expect(t.said.at(-1)).not.toContain("nothing new");
  });
});
