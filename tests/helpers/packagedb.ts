// packagedb.ts — the library database's packages in memory, behind the helper's own addresses (tools/bridge/library):
// what the "In DB" notes and 🗄 Save to DB are tested against. The real one is tested in bridge_library_saved_packages.
import type { PackageSave } from "../../src/library/packageroot";
import { uploadPairId } from "./uploadroot";

export type StoredPackage = PackageSave & { at: string; record: Record<string, any> };
export interface PackageDb {
  packages: Map<string, StoredPackage>;
  /** The reason every save is refused with; null = saved. */
  refuse: string | null;
  /** The helper does not answer at all. */
  down: boolean;
  /** Every request's address, in order. */
  asked: string[];
  fetch: typeof fetch;
}

const orNull = <T>(v: T | undefined): T | null => v ?? null;
function briefOf(p: StoredPackage) {
  const { source = {}, settings = {}, metadata = null } = p.record;
  return { at: p.at, name: orNull(p.record.uploadName), eps: p.epsBase64 !== null,
    source: { svgPath: orNull(source.svgPath), version: orNull(source.version), fingerprint: orNull(source.fingerprint) },
    settings: orNull(settings.fingerprint), metadata: metadata === null ? null : { state: metadata.state, fingerprint: metadata.fingerprint }, sheetState: orNull(p.record.sheetState) };
}

/** An icon the database holds beside them; `dir` = the folder it was made in. */
export interface IconBehind { dir: string; name: string; svg: string }
const iconRow = ({ dir, name, svg }: IconBehind) => {
  const id = uploadPairId(dir, name), svgPath = `${dir}/${name}_AI.svg`, svgName = `${name}_AI.svg`, fingerprint = "150:3400";
  const asset = { id, base: name, suffix: "", label: name, category: dir, tags: [], svgPath, svgName, version: 1, fingerprint, metaPath: `${svgPath}.json`, approved: true, aiPath: `${dir}/${name}_AI.png` };
  return { id, name: svgName, label: name, style: "base", category: dir, title: "", description: "", tags: [], version: 1, fingerprint, sourceRoot: "split_root", sourcePath: svgPath,
    approvedAt: "", updatedAt: "2026-12-25T10:00:00.000Z", usage: [], usedIn: [], exported: false, svgBytes: svg.length, asset };
};
/** Answers for the icons' own addresses (packageDb's `more`); `icons` is asked each time, `remove` takes some out. */
export const iconsBehind = (icons: () => readonly IconBehind[], remove: (gone: readonly IconBehind[]) => void = () => undefined) => (path: string, body: unknown): object | null => {
  const ids = (body as { ids?: string[] }).ids, all = icons(), has = all.filter((i) => ids === undefined || ids.includes(uploadPairId(i.dir, i.name)));
  if (path === "/library/status") return { available: true, path: "library.sqlite", counts: { icons: all.length, templates: 0, artboards: 0, usage: 0 } };
  if (path === "/library/icons/list") return { icons: has.map(iconRow) };
  if (path === "/library/icons/svg") return { svgs: Object.fromEntries(has.map((i) => [uploadPairId(i.dir, i.name), i.svg])) };
  if (path === "/library/icons/remove") { remove(has); return { removed: has.length }; }
  return null;
};

/** `more` answers the addresses this one does not know. */
export function packageDb(more: (path: string, body: unknown) => object | null = () => null): PackageDb {
  let clock = Date.parse("2026-12-25T10:00:00.000Z");
  const db: PackageDb = { packages: new Map(), refuse: null, down: false, asked: [], fetch: async (url, init) => {
    const path = new URL(String(url), "http://localhost").pathname;
    const body = (typeof init?.body === "string" ? JSON.parse(init.body) : {}) as { ids?: string[]; id?: string; items?: PackageSave[]; remove?: string[] };
    db.asked.push(path);
    if (db.down) throw new TypeError("Failed to fetch");
    const say = (value: object, status = 200) => new Response(JSON.stringify({ ok: status === 200, ...value }), { status });
    const picked = () => [...db.packages.values()].filter((p) => body.ids === undefined || body.ids.includes(p.id));
    if (path === "/library/packages/saved") return say({ packages: Object.fromEntries(picked().map((p) => [p.id, briefOf(p)])) });
    if (path === "/library/packages/texts") return say({ texts: Object.fromEntries(picked().filter((p) => p.record.metadata).map((p) => [p.id, p.record.metadata])) });
    if (path === "/library/packages/list") return say({ packages: [...db.packages.values()].map(({ svg, epsBase64, at, ...p }) => ({ ...p, svgBytes: svg.length, epsBytes: epsBase64?.length ?? 0, updatedAt: at })) });
    if (path === "/library/packages/files") { const p = db.packages.get(body.id ?? ""); return say({ files: p === undefined ? null : { svg: p.svg, epsBase64: p.epsBase64 } }); }
    if (path === "/library/packages/put") {
      if (db.refuse !== null) return say({ reason: db.refuse }, 500);
      for (const p of body.items ?? []) db.packages.set(p.id, { ...p, at: new Date(clock += 1000).toISOString() } as StoredPackage);
      for (const id of body.remove ?? []) db.packages.delete(id);
      return say({ saved: (body.items ?? []).length });
    }
    return say(more(path, body) ?? { data: [] });
  } };
  return db;
}
