// autodraft.ts — what is typed in the window ⏱ Auto upload, one draft per stock: from the
// stored settings, to settings that can be used (or what is wrong with them), and what
// Save makes of it. Pure.

import { autoSiteOf, isOn, MAX_BELOW, MAX_TIMES, parseHours, parseWhole, turnedOff, turnedOn, withSettings, type AutoDoc, type AutoSettings, type AutoStockId } from "./automodel";
import type { UploadFactory } from "./factorymodel";

/** The numbers as they are typed. */
export type AutoField = "every" | "below" | "times" | "wait";
export interface AutoDraft extends Record<AutoField, string> { on: boolean; factoryId: string; folder: string }

/**
 * Shutterstock works for one folder: the user keeps their hand-made icons in it, and an icon's
 * texts are typed in from there. So another folder that is open meanwhile is never sent to it.
 */
export const hasFolder = (stock: AutoStockId): boolean => stock === "shutterstock";

/** `open` = the folder that is open now. Turned on anew, it takes that one; while it is on, it keeps its own. */
export function draftOf(doc: AutoDoc, open: string): AutoDraft {
  const { everyH, below, times, waitH, factoryId, folder } = doc.settings, on = isOn(doc);
  return {
    on, every: String(everyH), below: String(below), times: String(times), wait: String(waitH), factoryId,
    folder: !hasFolder(doc.stock) ? "" : on ? folder : open || folder,
  };
}

/** The chosen factory; the stock's first one when none was ever chosen; "" when the chosen one is gone. */
export function factoryOf(draft: AutoDraft, factories: readonly UploadFactory[]): string {
  return (draft.factoryId === "" ? factories[0] : factories.find((f) => f.id === draft.factoryId))?.id ?? "";
}

/** The typed settings of a stock, or what is wrong with them. `factories` = its own. */
export function settingsOf(stock: AutoStockId, draft: AutoDraft, factories: readonly UploadFactory[]): AutoSettings | string {
  const everyH = parseHours(draft.every), waitH = parseHours(draft.wait), below = parseWhole(draft.below, MAX_BELOW), times = parseWhole(draft.times, MAX_TIMES);
  const factoryId = factoryOf(draft, factories), { name } = autoSiteOf(stock);
  if (factories.length === 0) return `Make a factory for ${name} first (🏭 Factory).`;
  if (factoryId === "") return `The factory chosen for ${name} is gone: choose another one.`;
  if (hasFolder(stock) && draft.folder === "") return `Open the folder with the icons for ${name} first.`;
  if (everyH === null || waitH === null) return `${name}: write the hours, 0.25 (15 minutes) to 168.`;
  if (below === null) return `${name}: write how many files should be in review, 1 to ${MAX_BELOW}.`;
  if (times === null) return `${name}: write how many times to run the factory, 1 to ${MAX_TIMES}.`;
  return { folder: draft.folder, factoryId, everyH, waitH, below, times };
}

/** What Save makes of a stock: turned on, turned off, or going on with other settings. */
export function savedDoc(doc: AutoDoc, draft: AutoDraft, settings: AutoSettings | string, now: number): AutoDoc {
  const usable = typeof settings === "string" ? doc.settings : settings;
  if (!draft.on) return { ...doc, settings: usable, state: isOn(doc) ? turnedOff(now, "Turned off") : doc.state };
  return isOn(doc) ? withSettings(doc, usable, now) : { ...doc, settings: usable, state: turnedOn(now) };
}
