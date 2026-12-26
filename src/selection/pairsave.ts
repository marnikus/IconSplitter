// pairsave.ts — many pair files saved together (2026-12-26, docs/current/sor/folder-saving.md; user: "why saving review
// decisions take several minutes?"). One after another in the browser is ~205 ms each, 5 min 11 s for 1,516. The helper
// replaces them in a few requests; what it cannot (a new file, no helper, a folder it does not know) the browser writes as
// before, several at a time. Each file is still written as a copy, checked, then put in its place.
import type { DirHandleLike } from "../lib/fs";
import { mapLimited } from "../lib/limiter";
import { parsePairMeta, serializePairMeta, type PairMeta } from "../lib/pairmeta";
import { replaceTexts } from "../state/folderscan";
import { forgetPairFiles } from "./paircache";
import { saveMetaAt } from "./pairstore";

/** `path`: the pair file, relative to the root. */
export interface PairSave { path: string; meta: PairMeta }
type Writer = (root: DirHandleLike, path: string, meta: PairMeta) => Promise<void>;

/** Files the browser writes at a time. */
const BROWSER_AT_ONCE = 8;

/** Never throws: answers the files that could not be saved, and why. `byBrowser`: how one is written there. */
export async function savePairFiles(root: DirHandleLike, saves: readonly PairSave[], byBrowser: Writer = saveMetaAt): Promise<Map<string, unknown>> {
  const failed = new Map<string, unknown>(), metas = new Map(saves.map((s) => [s.path, s.meta])); // a file named twice: the last word counts
  const good = [...metas].flatMap(([path, meta]) => {
    const text = serializePairMeta(meta);
    if (path !== "" && parsePairMeta(text).ok) return [{ path, text }];
    failed.set(path, new Error("the pair has no file it could be saved in"));
    return [];
  });
  forgetPairFiles(good.map((t) => t.path)); // no scan may serve the version this write replaces
  await mapLimited(await replaceTexts(root, good), BROWSER_AT_ONCE, async ({ path }) => {
    try { await byBrowser(root, path, metas.get(path)!); } catch (error) { failed.set(path, error); }
  });
  return failed;
}
