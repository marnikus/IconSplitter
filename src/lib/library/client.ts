// library/client.ts — the app's side of the library database (2026-12-18,
// docs/current/sor/library-db.md). The database is one SQLite file owned by the
// local helper (tools/bridge/library); the app only talks HTTP to it. Nothing
// here throws: a helper that is down, too old or without a database is an
// answer with a reason, and the app stays on the folder method.
import { DEFAULT_HELPER_URL, HELPER_FIX_HINT, helperBase } from "../helperurl";
import { isRecord } from "../isrecord";

export interface LibraryCounts { icons: number; templates: number; artboards: number; usage: number; packages?: number }

/** An exported package in the database's list: its record and where it sits — no file content. */
export interface LibraryPackageRow { id: string; kind: "icon" | "sheet"; exportDir: string; stem: string; record: unknown; svgBytes: number; epsBytes: number; sheet: unknown; updatedAt: string }
/** A package as it is saved: the record, the SVG code and the EPS (base64). Never an image. */
export interface LibraryPackage { id: string; kind: "icon" | "sheet"; exportDir: string; stem: string; record: unknown; svg: string; epsBase64: string | null; sheet: unknown }
export interface LibraryStatus { available: boolean; path?: string; counts?: LibraryCounts; reason?: string }

/** One approved icon as the database keeps it. */
export interface LibraryIcon {
  id: string; name: string; label: string; style: string; category: string;
  svg: string; fingerprint: string; version: number;
  title: string; description: string; tags: string[];
  /** The whole pair file, export record and similarity index — nothing of the JSON files is lost. */
  pair: unknown; exportRecord: unknown; index: unknown;
  usage: Array<{ artboardId: string; at: string }>;
  sourceRoot: string; sourcePath: string; approvedAt: string;
  /** The folder it was taken from, as a label (2026-12-28; an older helper says none). It is never opened with it. */
  folder?: string;
  /** The builder's own row for the icon (schema 2): Database mode shows it exactly as it was imported. */
  asset?: unknown;
}

/** A listed icon: everything but the SVG code and the documents. */
export type LibraryIconSummary = Omit<LibraryIcon, "svg" | "pair" | "exportRecord" | "index"> & {
  svgBytes: number; updatedAt: string; exported: boolean; usedIn: string[];
  /** Its group (schema 11, library/groups.ts): 0 = Ungrouped; an older helper says none. */
  groupId?: number; group?: string;
};

export interface LibrarySheet { id: string; name: string; folder: string | null; json: unknown }
export interface LibraryArtboard extends LibrarySheet { templateId: string; exportedAt: string | null; uploadName: string | null }

export type LibraryAnswer<T> = { ok: true; value: T } | { ok: false; reason: string };

const DOWN = `the helper is not running — ${HELPER_FIX_HINT}`;
const OLD = "this helper is an older one without the library database — restart it (run_ftp_bridge.bat)";
/** The answer of a helper that predates a route. */
export const OLD_HELPER = OLD;

/** The helper's answer to one request; null = it did not answer. */
async function sent(route: string, body: unknown, base?: string, keepalive = false): Promise<Response | null> {
  try {
    return await fetch(`${helperBase(base ?? DEFAULT_HELPER_URL)}${route}`, body === undefined ? undefined
      : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive });
  } catch {
    return null;
  }
}

/** One request to the helper (also library/databases.ts). `keepalive`: it is sent even when the page closes now. */
export async function ask<T>(route: string, body: unknown, base?: string, keepalive = false): Promise<LibraryAnswer<T>> {
  const res = await sent(route, body, base, keepalive);
  return res === null ? { ok: false, reason: DOWN } : answerOf<T>(res);
}

/** A request that is answered with a file (a picture): its bytes are taken as they come, nothing is converted on the page. */
export async function askFile(route: string, body: unknown, base?: string): Promise<LibraryAnswer<Blob>> {
  const res = await sent(route, body, base), file = res?.ok === true && !(res.headers.get("content-type") ?? "json").includes("json");
  if (res !== null && file) return { ok: true, value: await res.blob() };
  const said = res === null ? { ok: false as const, reason: DOWN } : await answerOf(res);
  return said.ok ? { ok: false, reason: OLD } : said;
}

/** The helper's answer; a stand-in fetch that answers nothing (tests) is no helper either (2026-12-30: it threw outside any catch). */
async function answerOf<T>(res: Response | undefined): Promise<LibraryAnswer<T>> {
  if (typeof res?.json !== "function") return { ok: false, reason: DOWN };
  const out: unknown = await res.json().catch(() => null);
  if (res.status === 404) return { ok: false, reason: OLD };
  if (!res.ok || !isRecord(out)) return { ok: false, reason: isRecord(out) && typeof out.reason === "string" ? out.reason : `the helper answered HTTP ${res.status}` };
  const { ok: _ok, ...value } = out;
  return { ok: true, value: value as T };
}

/** Whether a database can be used now, and what it holds. */
export async function libraryStatus(base?: string): Promise<LibraryStatus> {
  const got = await ask<LibraryStatus>("/library/status", undefined, base);
  if (!got.ok) return { available: false, reason: got.reason };
  const s = got.value;
  return s.available === true ? { available: true, path: s.path, counts: s.counts } : { available: false, reason: s.reason ?? "the helper has no library database", ...(s.path === undefined ? {} : { path: s.path }) };
}

export const putIcons = (icons: readonly LibraryIcon[], base?: string) => ask<{ saved: number }>("/library/icons/put", { icons }, base);
/** Another drawing of an icon the database has; the rest of it stays. `saved` 0 = it has no such icon. */
export const redrawIcon = (icon: { id: string; svg: string; fingerprint: string }, base?: string) => ask<{ saved: number }>("/library/icons/redraw", icon, base);
/** `ids`: only these (an older helper sends all of them). */
export const listIcons = (base?: string, ids?: readonly string[]) => ask<{ icons: LibraryIconSummary[] }>("/library/icons/list", ids === undefined ? {} : { ids }, base);
/** One icon the database has: its version, "size:time" of the SVG file it was saved from, when it was saved, its drawing's mark (drawingmark.ts; an older helper says none). */
export interface SavedIcon { version: number; fingerprint: string; at: string; drawing?: string }
const isSaved = (v: unknown): v is [number, string, string, unknown?] => Array.isArray(v) && typeof v[0] === "number" && typeof v[1] === "string" && typeof v[2] === "string";

/** Which icons the database has, briefly (the note on Generate SVG's rows). */
export async function savedIcons(ids: readonly string[] | null, base?: string): Promise<LibraryAnswer<Map<string, SavedIcon>>> {
  const got = await ask<{ icons: unknown }>("/library/icons/saved", ids === null ? {} : { ids }, base);
  if (!got.ok) return got;
  if (!isRecord(got.value.icons)) return { ok: false, reason: OLD };
  return { ok: true, value: new Map(Object.entries(got.value.icons).flatMap(([id, v]) => (isSaved(v) ? [[id, { version: v[0], fingerprint: v[1], at: v[2], ...(typeof v[3] === "string" ? { drawing: v[3] } : {}) }] as const] : []))) };
}
export interface NamedSheet { id: string; name: string }
/** What left: the icons, and with the declined ones their finished files and the sheets that have no other icon; `waiting` sheets have an empty cell now. An older helper takes out the icons alone and names nothing. */
export interface LeftWithIcons { removed: number; packages?: string[]; artboards?: NamedSheet[]; waiting?: NamedSheet[] }
/** `declined`: those of the icons the user refused; the others are only not approved now. */
export const removeIcons = (ids: readonly string[], declined: readonly string[], base?: string) => ask<LeftWithIcons>("/library/icons/remove", { ids, declined }, base);
/** Undo of a removal (2026-12-26): what was removed last under these ids comes back as it was, and the sheets that left with these icons. Answers the ids that did. */
export const restoreRemoved = (icons: readonly string[], packages: readonly string[], base?: string) => ask<{ icons: string[]; packages: string[]; artboards?: string[] }>("/library/restore", { icons, packages }, base);
export interface TakenOut { at: string; declined: boolean }
/** Which of these icons the database took out, when, and whether the user declined it (2026-12-30); an older helper answers `OLD_HELPER`. */
export async function takenOutIcons(ids: readonly string[], base?: string): Promise<LibraryAnswer<ReadonlyMap<string, TakenOut>>> {
  const got = await ask<{ removed: unknown }>("/library/icons/removed", { ids }, base);
  if (!got.ok) return got;
  if (!isRecord(got.value.removed)) return { ok: false, reason: OLD };
  const one = (v: unknown): TakenOut | null => (isRecord(v) && typeof v.at === "string" ? { at: v.at, declined: v.declined === true } : null);
  return { ok: true, value: new Map(Object.entries(got.value.removed).flatMap(([id, v]) => { const t = one(v); return t === null ? [] : [[id, t] as const]; })) };
}
export const iconIndexes = (base?: string, ids?: readonly string[]) => ask<{ indexes: Record<string, unknown> }>("/library/icons/indexes", ids === undefined ? {} : { ids }, base);
export const iconSvgs = (ids: readonly string[], base?: string) => ask<{ svgs: Record<string, string> }>("/library/icons/svg", { ids }, base);
/** One line of the database's journal: which item, what happened, when. */
export interface LibraryChange { seq: number; at: string; kind: string; id: string; name: string; op: "added" | "changed" | "removed" }
export const listChanges = (limit = 200, base?: string) => ask<{ changes: LibraryChange[] }>("/library/changes/list", { limit }, base);
export const revertChange = (seq: number, base?: string) => ask<{ kind: string; id: string }>("/library/changes/revert", { seq }, base);
/** `path`: which database answered (2026-12-22) — the app can move between several. */
export const putDocuments = (items: ReadonlyArray<{ key: string; text: string }>, base?: string) => ask<{ saved: number; path?: string }>("/library/documents/put", { items }, base);
export const getDocuments = (keys: readonly string[], base?: string) => ask<{ documents: Record<string, string>; path?: string }>("/library/documents/get", { keys }, base);
export const putPackages = (items: readonly LibraryPackage[], remove: readonly string[] = [], base?: string) => ask<{ saved: number }>("/library/packages/put", { items, remove }, base);
/** A record is mostly its export settings, and hundreds share the same ones: the answer names them, here they are put back. */
function wholeRecord(record: unknown, kept: Readonly<Record<string, unknown>>): unknown {
  const s = isRecord(record) && isRecord(record.settings) ? record.settings : null;
  return s !== null && typeof s.same === "string" && kept[s.same] !== undefined ? { ...(record as object), settings: kept[s.same] } : record;
}

/** Every finished package. An older helper sends the records whole. */
export async function listPackages(base?: string): Promise<LibraryAnswer<{ packages: LibraryPackageRow[] }>> {
  const got = await ask<{ packages: LibraryPackageRow[]; settings?: unknown }>("/library/packages/list", { shared: true }, base);
  if (!got.ok) return got;
  const kept = isRecord(got.value.settings) ? got.value.settings : {};
  return { ok: true, value: { packages: got.value.packages.map((p) => ({ ...p, record: wholeRecord(p.record, kept) })) } };
}
export const packageFiles = (id: string, base?: string) => ask<{ files: { svg: string; epsBase64: string | null } | null }>("/library/packages/files", { id }, base);
export const putTemplates = (items: readonly LibrarySheet[], remove: readonly string[] = [], base?: string) => ask<{ saved: number }>("/library/templates/put", { items, remove }, base);
export const listTemplates = (base?: string) => ask<{ templates: LibrarySheet[] }>("/library/templates/list", {}, base);
export const putArtboards = (items: readonly LibraryArtboard[], remove: readonly string[] = [], base?: string) => ask<{ saved: number }>("/library/artboards/put", { items, remove }, base);
/** `removed`: icons taken out of the database that an artboard still has, id → name (2026-12-26; an older helper says none). */
export const listArtboards = (base?: string) => ask<{ artboards: LibraryArtboard[]; removed?: Record<string, string> }>("/library/artboards/list", {}, base);
/** What the database's finished files of one item were made from, and when they were saved (tools/bridge/library/packages.mjs). */
export interface SavedPackage {
  at: string;
  /** The upload file name its files carry. */
  name: string | null;
  eps: boolean;
  source: { svgPath: string | null; version: number | null; fingerprint: string | null };
  /** The export settings' fingerprint. */
  settings: string | null;
  metadata: { state: string; fingerprint: string } | null;
  /** An artboard: what it looked like (lib/svgBuilder/sheetstate.ts); null on older packages and icons. */
  sheetState: string | null;
  /** An artboard: the same without the icons' drawings (`sheetMarkOf`); missing = an older helper, or a package without its sheet. */
  sheetMark?: string;
}
/** Which finished files the database has, briefly: all of them, or only these ids. */
export async function savedPackages(ids: readonly string[] | null, base?: string): Promise<LibraryAnswer<Map<string, SavedPackage>>> {
  const got = await ask<{ packages: unknown }>("/library/packages/saved", ids === null ? {} : { ids }, base);
  if (!got.ok) return got;
  return isRecord(got.value.packages) ? { ok: true, value: new Map(Object.entries(got.value.packages) as Array<[string, SavedPackage]>) } : { ok: false, reason: OLD };
}
/** The metadata blocks of these packages' records. */
export const packageTexts = (ids: readonly string[], base?: string) => ask<{ texts: Record<string, unknown> }>("/library/packages/texts", { ids }, base);
