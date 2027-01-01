// editedsheets.ts — finished sheets that are not what their files were made from any more (2027-01-01,
// docs/current/sor/library-saves-itself.md; user: "if any changes on artboards made resave it automatically in DB. Including
// changing in any parts of work, also in metadata or text in banner"). Only the builder's own lists can tell: the database
// knows the icons of a sheet, not its look and words. The state is compared, not the clicks counted, so a sheet that was
// changed outside the app is found as well. Who makes the files is library/filefollower.ts, through sheetfollower.ts.
import { savedPackages, type SavedPackage } from "../lib/library/client";
import type { FileProblem } from "../lib/library/filelinks";
import type { FinalArtboard } from "../lib/svgBuilder/artboards";
import { breather } from "../lib/yield";
import { filesNow } from "../library/filelinks";
import { refreshPackages, savedPackageOf } from "../library/packagenotes";
import { loadBridgeConfig } from "../upload/configstore";
import { rereadUploadNames } from "../upload/uploadnamestore";
import { storeArtboards } from "./actions/artboards";
import type { BuilderActionContext } from "./actiontypes";
import { sheetEdit } from "./artboarddbstate";
import { recordsOf } from "./keptfiles";
import { namedAfterFiles } from "./textnames";

type Get = () => BuilderActionContext;
type Saved = (id: string) => SavedPackage | null | undefined;
interface Edited { artboard: FinalArtboard; problem: FileProblem }

/** There may be over a thousand, and after an icon's change each one's key is made anew: in slices, the page goes on between them. */
async function editsIn(ctx: BuilderActionContext, artboards: readonly FinalArtboard[], saved: Saved): Promise<Edited[]> {
  const { templates, artboards: all } = ctx.model, out: Edited[] = [], breathe = breather();
  for (const artboard of artboards) {
    await breathe();
    const problem = sheetEdit({ artboard, artboards: all, templates, assets: ctx.assets, saved: saved(artboard.id), files: filesNow(artboard.id) });
    if (problem !== null) out.push({ artboard, problem });
  }
  return out;
}

/** An accepted text the files do not have yet: one changed in the app named the sheet at once, one changed outside did not. */
const hasNewText = ({ metadata }: FinalArtboard, saved: SavedPackage | undefined): boolean =>
  metadata?.state === "accepted" && saved?.metadata?.state === "accepted" && saved.metadata.fingerprint !== metadata.fingerprint;

/** Names made from the files' older text follow the new one (lib/upload/textname.ts says which stay). true = some did. */
async function named(get: Get, edited: readonly Edited[], saved: ReadonlyMap<string, SavedPackage>): Promise<boolean> {
  const ids = edited.filter((e) => hasNewText(e.artboard, saved.get(e.artboard.id))).map((e) => e.artboard.id);
  if (ids.length === 0) return false;
  const records = await recordsOf(ids, loadBridgeConfig().url), ctx = get();
  const texts = new Map([...records].flatMap(([id, { metadata }]) => (metadata === null ? [] : [[id, { title: metadata.title, description: metadata.description }] as const])));
  const artboards = namedAfterFiles(ctx.model, texts);
  if (artboards !== null) storeArtboards(ctx, artboards);
  return artboards !== null;
}

/** What is due now. The notes of this page may be older than what the database has: it is asked about the ones they name. */
export async function editedSheets(get: Get): Promise<readonly FileProblem[]> {
  if (get().model.discovery === null) return []; // without its icons every sheet looks changed
  rereadUploadNames();
  if (savedPackageOf("") === undefined) await refreshPackages();
  const seen = (await editsIn(get(), get().model.artboards, savedPackageOf)).map((e) => e.artboard.id);
  if (seen.length === 0) return [];
  const got = await savedPackages(seen, loadBridgeConfig().url), now = get();
  if (!got.ok) return [];
  const edited = await editsIn(now, now.model.artboards.filter((a) => seen.includes(a.id)), (id) => got.value.get(id) ?? null);
  return await named(get, edited, got.value) ? [] : edited.map((e) => e.problem); // with their new names this is asked again in a moment
}
