// autodraft.ts — what is typed in the window ⏱ Auto upload, one draft per stock: from the
// stored settings, to settings that can be used (or what is wrong with them), and what
// Save makes of it. Pure.

import { PACKAGE_ROOT_NAME } from "../library/packageroot";
import { libraryMode } from "../state/librarymode";
import { MOST_ICONS } from "../lib/stockupload/creativeprices";
import { autoSiteOf, isDirect, isOn, MAX_BELOW, MAX_TIMES, parseHours, parseWhole, turnedOff, turnedOn, withSettings, type AutoDoc, type AutoSettings, type AutoStockId } from "./automodel";
import { DEFAULT_TIMES, parseTimes, type AutoTimes } from "./autotimes";
import type { UploadFactory } from "./factorymodel";

/** The numbers as they are typed. */
export type AutoField = "every" | "below" | "times" | "wait" | "icons";
export interface AutoDraft extends Record<AutoField, string> {
  on: boolean; factoryId: string; folder: string;
  /** Upload only at these times (`window` as typed). */
  limited: boolean; window: AutoTimes;
}

/**
 * Shutterstock works for one folder: the user keeps their hand-made icons in it, and an icon's
 * texts are typed in from there. 123RF takes hand-made vectors only. So another folder that is
 * open meanwhile is never sent to either of them, nor to Creative Market, whose answer about AI is for that folder.
 */
export const hasFolder = (stock: AutoStockId): boolean => stock !== "adobe-stock";

/**
 * `open` = the folder that is open now. Turned on anew, it takes that one; while it is on, it keeps its own. On 🗄 Database
 * there is no folder to choose or to wait for (2026-12-30): it works from the database, also one that was set up on 📁 Folders.
 */
export function draftOf(doc: AutoDoc, open: string): AutoDraft {
  const { everyH, below, times, waitH, minIcons, factoryId, folder, window: only } = doc.settings, on = isOn(doc);
  return {
    on, every: String(everyH), below: String(below), times: String(times), wait: String(waitH), icons: minIcons === 0 ? "" : String(minIcons), factoryId, limited: only !== null, window: only ?? DEFAULT_TIMES,
    folder: !hasFolder(doc.stock) ? "" : libraryMode() === "database" ? PACKAGE_ROOT_NAME : on ? folder : open || folder,
  };
}

/** The chosen factory; the stock's first one when none was ever chosen; "" when the chosen one is gone. */
export function factoryOf(draft: AutoDraft, factories: readonly UploadFactory[]): string {
  return (draft.factoryId === "" ? factories[0] : factories.find((f) => f.id === draft.factoryId))?.id ?? "";
}

type Typed = Pick<AutoSettings, "everyH" | "waitH" | "below" | "times" | "minIcons" | "window">;

/** Creative Market alone is asked for it, and the user has to say it. */
const iconsOf = (stock: AutoStockId, typed: string): number | null => (isDirect(stock) ? parseWhole(typed, MOST_ICONS) : 0);

/** The numbers and times as typed, or which one cannot be used. */
function typedOf(stock: AutoStockId, draft: AutoDraft): Typed | string {
  const { name } = autoSiteOf(stock), minIcons = iconsOf(stock, draft.icons);
  const everyH = parseHours(draft.every), waitH = parseHours(draft.wait), below = parseWhole(draft.below, MAX_BELOW), times = parseWhole(draft.times, MAX_TIMES);
  const only = draft.limited ? parseTimes(draft.window) : null;
  if (everyH === null || waitH === null) return `${name}: write the hours, 0.25 (15 minutes) to 168.`;
  if (below === null) return `${name}: write how many files should be in review, 1 to ${MAX_BELOW}.`;
  if (times === null) return `${name}: write how many times to run the factory, 1 to ${MAX_TIMES}.`;
  if (minIcons === null) return `${name}: write how many icons a sheet must have at least, 1 to ${MOST_ICONS} (1 = also single icons).`;
  if (draft.limited && only === null) return `${name}: write both times between which it may upload.`;
  return { everyH, waitH, below, times, minIcons, window: only };
}

/** The typed settings of a stock, or what is wrong with them. `factories` = its own. */
export function settingsOf(stock: AutoStockId, draft: AutoDraft, factories: readonly UploadFactory[]): AutoSettings | string {
  const factoryId = factoryOf(draft, factories), { name } = autoSiteOf(stock);
  if (factories.length === 0) return `Make a factory for ${name} first (🏭 Factory).`;
  if (factoryId === "") return `The factory chosen for ${name} is gone: choose another one.`;
  if (hasFolder(stock) && draft.folder === "") return `Open the folder with the icons for ${name} first.`;
  const typed = typedOf(stock, draft);
  return typeof typed === "string" ? typed : { folder: draft.folder, factoryId, ...typed };
}

/** What Save makes of a stock: turned on, turned off, or going on with other settings. */
export function savedDoc(doc: AutoDoc, draft: AutoDraft, settings: AutoSettings | string, now: number): AutoDoc {
  const usable = typeof settings === "string" ? doc.settings : settings;
  if (!draft.on) return { ...doc, settings: usable, state: isOn(doc) ? turnedOff(now, "Turned off") : doc.state };
  return isOn(doc) ? withSettings(doc, usable, now) : { ...doc, settings: usable, state: turnedOn(now, doc.stock) };
}
