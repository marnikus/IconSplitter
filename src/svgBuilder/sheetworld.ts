// sheetworld.ts — whose templates and artboards the builder shows (2026-12-26, docs/current/sor/library-db-sheets.md; user:
// "it should be now available in the database switch… but now exists in the database only. Leave the old approach with
// folder to the folders switch only"). 📁 Folders and 🗄 Database each have their own lists: the same sheet has the same
// id in both, but other icon ids. The lists of one side are never saved over the other's (artboardstore.ts,
// templatestore.ts, actions/librarysource.ts), and on Database nothing is written into a folder (actions/sheetsroot.ts).
import { libraryMode, type LibraryMode } from "../state/librarymode";
import { readKey, writeKey } from "../state/safestorage";

/** Which side what the stage shows came from: another one after a restart, and it is opened again from its own list. */
export const STAGE_WORLD_KEY = "iconSplitter.svgBuilder.stageFrom.v1";

let world: LibraryMode = "folder";

/** The side the lists on the screen belong to. It follows the top bar's switch once the other side's lists have arrived. */
export const sheetWorld = (): LibraryMode => world;
export const onDatabase = (): boolean => world === "database";
export function setSheetWorld(next: LibraryMode): void { world = next; }

export const stageWorld = (): LibraryMode => (readKey(STAGE_WORLD_KEY) === "database" ? "database" : "folder");
export function setStageWorld(next: LibraryMode): void { if (stageWorld() !== next) writeKey(STAGE_WORLD_KEY, next); }

/** Tests: as after a fresh start. */
export function resetSheetWorld(): void { world = "folder"; }

const STAGE_STEPS = new Set(["builderArtboards", "builderChecked", "builderConfig", "builderRows", "builderSvgEdit"]);
/** Steps that change an icon itself: its file on 📁 Folders, the database on 🗄 Database (2026-12-28, docs/current/sor/database-without-folders.md). */
const ICON_STEPS = new Set(["decisions", "svgReview", "svgEdit", "svgVersionRemove", "svgPasteOverwrite", "iconParts"]);
interface Step { type: string }
/** The side a step belongs to is where the app was; null = it is no matter of sides (what is checked, …). */
function sideNow({ type }: Step): LibraryMode | null {
  if (STAGE_STEPS.has(type)) return world;
  return ICON_STEPS.has(type) ? libraryMode() : null;
}
/** Undo steps of the sheets and of the icons hold one side's things: the side is noted on them (`{}` = Folders, as every older step). */
export const stepWorld = (step: Step): { world?: "database" } => (sideNow(step) === "database" ? { world: "database" } : {});
/** Why a step cannot be undone or redone now; null = it can. */
export function stepElsewhere(step: Step & { label: string; world?: "database" }): string | null {
  const now = sideNow(step);
  if (now === null || (step.world ?? "folder") === now) return null;
  return `“${step.label}” was done on ${step.world === "database" ? "🗄 Database" : "📁 Folders"} — switch there first`;
}
