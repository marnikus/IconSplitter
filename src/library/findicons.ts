// library/findicons.ts — old work whose icon the database never had (2026-12-26, docs/current/sor/library-file-links.md;
// user: "research all old work and find out if this artboard was made from current or old icons"). The finished files' record
// says where their icon's own file is: it is looked for in the folders the tabs have open. An approved icon is saved to the
// database, and so linked; one that is declined or not approved is noted as that. Each is looked for once in a session; a
// folder the browser may not read yet says nothing about it.
import { beginFileLoad } from "../lib/fileload";
import type { DirHandleLike } from "../lib/fs";
import { askFileLinks, type FileLink, type PairPlace } from "../lib/library/filelinks";
import { mapLimited } from "../lib/limiter";
import { markedName } from "../lib/naming";
import { metaFileName } from "../lib/pairpath";
import { log } from "../log/logstore";
import { loadPairAt } from "../selection/pairstore";
import { ROOT_KEYS, rootAccess, workingRoot } from "../state/tabroot";
import { createReviewPlaces, type SvgReviewRec } from "../svg/reviewundo";
import { loadBridgeConfig } from "../upload/configstore";
import { saveApprovedIcons, syncReviewsToLibrary } from "./approvalsync";

/** Files read at a time. */
const AT_ONCE = 16;
let looked = new Set<string>(), busy = false;

/** Its icon was searched for in every open folder. */
export const wasLookedFor = (id: string): boolean => looked.has(id);
export function resetLookups(): void { looked = new Set(); busy = false; }

interface Folder { handleKey: string; root: DirHandleLike }

/** The tabs' folders, each once. `all`: none of them is locked. */
export async function openFolders(): Promise<{ folders: Folder[]; all: boolean }> {
  const folders: Folder[] = [];
  let all = true;
  for (const handleKey of Object.values(ROOT_KEYS)) {
    const root = await workingRoot(handleKey);
    if (root === null || folders.some((f) => f.root === root)) continue;
    if ((await rootAccess(root)) === "open") folders.push({ handleKey, root }); else all = false;
  }
  return { folders, all };
}

const metaPathOf = ({ dir, base, suffix }: PairPlace): string => { const name = metaFileName(markedName(base, suffix, ".png")); return dir === "" ? name : `${dir}/${name}`; };

/** The icon's decision in the first folder that has its file; null = none has. */
async function decisionOf(id: string, pair: PairPlace, folders: readonly Folder[]): Promise<SvgReviewRec | null> {
  const metaPath = metaPathOf(pair);
  for (const { handleKey, root } of folders) {
    const { meta, path } = await loadPairAt(root, metaPath).catch(() => ({ meta: null, path: metaPath }));
    if (meta !== null && meta.id === id) return { id, review: meta.review, at: { handleKey, metaPath: path } };
  }
  return null;
}

async function decisionsOf(ids: readonly string[], links: Readonly<Record<string, FileLink>>, folders: readonly Folder[]): Promise<SvgReviewRec[]> {
  const load = beginFileLoad("library", "Looking for the icons of finished files", { total: ids.length, delayMs: 400 });
  try {
    const got = await mapLimited(ids, AT_ONCE, async (id) => { const pair = links[id]?.pair, rec = pair === undefined ? null : await decisionOf(id, pair, folders); load.settle(); return rec; });
    return got.filter((rec): rec is SvgReviewRec => rec !== null);
  } finally {
    load.end();
  }
}

function report(asked: number, found: number, gone: number): string | null {
  if (found + gone === 0) return null;
  const parts = [found > 0 ? `${found} found in the folder and saved to the database` : "", gone > 0 ? `${gone} not approved there` : "", asked > found + gone ? `${asked - found - gone} not found` : ""];
  const line = `The icons of ${asked} finished file(s) were not in the database: ${parts.filter((p) => p !== "").join(", ")}`;
  log({ feature: "library", action: "old-files-checked", detail: line });
  return line;
}

/** Looks for the icons of these packages that were not looked for yet; what was found is said. */
export async function findIcons(unlinked: readonly string[], say: (msg: string) => void): Promise<void> {
  const ids = unlinked.filter((id) => !looked.has(id));
  if (busy || ids.length === 0) return;
  busy = true;
  try {
    const { folders, all } = await openFolders();
    if (folders.length === 0) return;
    const got = await askFileLinks(loadBridgeConfig().url, true);
    if (!got.ok) return;
    const recs = await decisionsOf(ids, got.value.links, folders), approved = recs.filter((r) => r.review === "approved"), gone = recs.filter((r) => r.review !== "approved");
    for (const id of all ? ids : recs.map((r) => r.id)) looked.add(id);
    const saved = approved.length === 0 ? 0 : (await saveApprovedIcons(approved, { placeOf: createReviewPlaces() })).saved.size;
    await syncReviewsToLibrary(gone.map((r) => ({ ...r, review: "pending" as const }))); // only noted: nobody clicked now, so their files stay and the bar asks
    const line = report(ids.length, saved, gone.length);
    if (line !== null) say(line);
  } finally {
    busy = false;
  }
}
