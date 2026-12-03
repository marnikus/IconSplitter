// svg_register_missing.test.ts — "Register existing SVGs" makes the pair's
// record match the folder (2026-12-03, user: "the SVG was deleted in the folder
// but after registering again it still says this has an SVG version that
// cannot display — make it clean if it was removed, or add it if a new one was
// added"). A recorded SVG version whose file is no longer in the pair's folder
// is taken out of the pair file; the shown version falls back to the newest one
// left. Only "generated" records claim a file; a failed run's record, a record
// in another folder, and a folder that cannot be listed are left alone.
// first: this helper installs the in-memory folder store before any app module binds the real one
import { FOG, installSvgPanelHooks } from "./helpers/svgpanel";
import { describe, expect, it } from "vitest";
import { parsePairMeta, serializePairMeta } from "../src/lib/pairmeta";
import { planMissing } from "../src/lib/svgimport";
import { runRegisterFor } from "../src/svg/registerexisting";
import { toRow } from "../src/svg/rowmodel";
import { svgSource, pairMetaFor, svgVersion } from "./helpers/svgpair";
import { FakeDir, FakeFile } from "./helpers/fakefs";

installSvgPanelHooks();

const doc = (fill: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M2 2h20v20H2z" fill="${fill}"/></svg>`;
type Versions = Parameters<typeof pairMetaFor>[1];

function rootWith(files: Record<string, string>, versions: Versions, preferred: number | null): FakeDir {
  const root = new FakeDir("split_root");
  const arch = new FakeDir("architecture");
  arch.children.set("fog.png", new FakeFile("fog.png", 12, 3000, "a"));
  arch.children.set("fog_AI.png", new FakeFile("fog_AI.png", 20, 3100, "b"));
  for (const [name, body] of Object.entries(files)) arch.children.set(name, new FakeFile(name, body.length, 3200, body));
  const meta = pairMetaFor(svgSource(FOG, { name: "fog_AI.png" }), versions, "approved", preferred);
  arch.children.set("fog_AI.svg.json", new FakeFile("fog_AI.svg.json", 10, 3300, serializePairMeta(meta)));
  root.children.set("architecture", arch);
  const recs = [{ pair_id: FOG, source: "architecture/fog.png", ai_result: "architecture/fog_AI.png", decision: "approved", reviewed_at: "2026-10-01T09:00:00.000Z" }];
  root.children.set("review-decisions.json", new FakeFile("review-decisions.json", 10, 10, JSON.stringify({ records: recs })));
  return root;
}

function onDisk(root: FakeDir) {
  const file = (root.children.get("architecture") as FakeDir).children.get("fog_AI.svg.json") as FakeFile;
  const parsed = parsePairMeta(file.text);
  if (!parsed.ok) throw new Error("the pair file no longer parses");
  return parsed.meta;
}

function ctxFor(root: FakeDir, versions: Versions, preferred: number | null) {
  const source = svgSource(FOG, { name: "fog_AI.png" });
  const row = toRow(source, pairMetaFor(source, versions, "approved", preferred), false);
  const said: { msg: string; err: boolean }[] = [];
  const refs = { root: { current: root }, metas: new Map(), abort: { current: null }, queue: { current: [] }, key: { current: null } };
  const ctx = {
    refs, rows: [row],
    say: (msg: string, err = false) => { said.push({ msg, err }); },
    setRowsFn: (fn: (rows: typeof row[]) => typeof row[]) => { ctx.rows = fn(ctx.rows); },
  };
  return { ctx, said };
}

async function register(files: Record<string, string>, versions: Versions, preferred: number | null) {
  const root = rootWith(files, versions, preferred);
  const { ctx, said } = ctxFor(root, versions, preferred);
  await runRegisterFor(ctx as never, [FOG]);
  return { root, ctx, said };
}

const v = (n: number, o: Parameters<typeof svgVersion>[1] = {}) => svgVersion(n === 1 ? "architecture/fog_AI.svg" : `architecture/fog_AI_v${n}.svg`, { version: n, ...o });

describe("register makes the record match the folder", () => {
  it("the only SVG was deleted: the version leaves the pair file and the row has no SVG", async () => {
    const { root, ctx, said } = await register({}, [v(1)], 1);
    expect(onDisk(root).versions).toEqual([]);
    expect(onDisk(root).preferred).toBeNull();
    expect(ctx.rows[0].status).not.toBe("generated");
    expect(ctx.rows[0].newest).toBeNull();
    expect(said.at(-1)).toEqual({ msg: "1 SVG version no longer in the folder removed from fog_AI", err: false });
  });

  it("the shown one was deleted: it leaves, the newest one left is shown", async () => {
    const { root, said } = await register({ "fog_AI.svg": doc("#111") }, [v(1), v(2)], 2);
    expect(onDisk(root).versions.map((x) => x.version)).toEqual([1]);
    expect(onDisk(root).preferred).toBe(1);
    expect(said.at(-1)?.msg).toBe("1 SVG version no longer in the folder removed from fog_AI — v1 is now shown");
  });

  it("one deleted and a new one added: the old record leaves, the new file is registered", async () => {
    const { root, said } = await register({ "fog_AI_v2.svg": doc("#222") }, [v(1)], 1);
    expect(onDisk(root).versions.map((x) => [x.version, x.svgPath])).toEqual([[2, "architecture/fog_AI_v2.svg"]]);
    expect(onDisk(root).preferred).toBe(2);
    expect(said.at(-1)?.msg).toBe("1 existing SVG registered — v2 is now shown · 1 no longer in the folder removed");
  });

  it("a failed run's record and a record in another folder stay; nothing else is written", async () => {
    const kept = [v(1, { status: "failed" }), svgVersion("elsewhere/fog_AI_v3.svg", { version: 3 })];
    const { root, said } = await register({}, kept, null);
    expect(onDisk(root).versions.map((x) => x.version)).toEqual([1, 3]);
    expect(said.at(-1)?.msg).toMatch(/^No existing SVG for/);
  });

  it("a folder that cannot be listed removes nothing", async () => {
    const root = rootWith({}, [v(1)], 1);
    const { ctx, said } = ctxFor(root, [v(1)], 1);
    root.children.delete("architecture");
    await runRegisterFor(ctx as never, [FOG]);
    expect(ctx.rows[0].newest?.version).toBe(1);
    expect(said.at(-1)?.msg).not.toMatch(/removed/);
  });
});

describe("planMissing", () => {
  it("lists generated records of this folder whose file is not there (case-insensitive names)", () => {
    const versions = [v(1), v(2), v(3, { status: "interrupted" }), svgVersion("other/fog_AI_v4.svg", { version: 4 }), svgVersion("", { version: 5 })];
    expect(planMissing("architecture", ["FOG_AI.svg"], versions)).toEqual([2]);
  });
});
