// autowords.ts — ⏱ Auto upload in words: the clock, what comes next and what it may
// add, and the bar while it looks at a stock. Pure.

import { PACKAGE_ROOT_NAME } from "../library/packageroot";
import { libraryMode } from "../state/librarymode";
import type { AdobeProcess } from "./adoberun";
import { files, type AdobeBar } from "./adobewords";
import { siteOf } from "./runsites";
import { products } from "./creativewords";
import { autoSiteOf, dueAt, isDirect, outsideTimes, type AutoDoc, type AutoSettings, type AutoStockId } from "./automodel";
import { timesWords } from "./autotimes";

/** What the factory would send now. */
export interface AutoForecast { name: string; icons: number; files: number; /** Why nothing can go. */ problem: string | null }

/** "0:42:10" */
export function autoClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

export const icons = (n: number): string => `${n} ${n === 1 ? "icon" : "icons"}`;

function addWords({ stock, settings: { below } }: AutoDoc, forecast: AutoForecast | null): string {
  if (forecast === null) return "";
  if (forecast.problem !== null) return `cannot add anything now: ${forecast.problem}`;
  if (isDirect(stock)) return `makes ${products(forecast.icons)} with “${forecast.name}”`;
  return `fewer than ${files(below)} in review: adds ${files(forecast.files)} (${icons(forecast.icons)}) with “${forecast.name}”`;
}

export interface AutoLine { clock: string; what: string; then: string }

const uploadedWords = (n: number, tab: string): string => `${files(n)} ${n === 1 ? "was" : "were"} uploaded; once they are in ${tab}, everything there is submitted`;

/** 123RF's submit fetches the uploaded files itself. */
function submitWords({ stock, state }: AutoDoc): string {
  const { short, tab, takesIn } = autoSiteOf(stock), n = state.sent;
  if (takesIn !== true || n === 0) return `everything in ${tab} is submitted; until then nothing is added`;
  if (state.looks > 0) return `${short} still works on ${files(n)}; once they are in ${tab}, everything there is submitted`;
  return `${files(n)} ${n === 1 ? "was" : "were"} uploaded; ${short} takes them in, then everything in ${tab} is submitted`;
}

/** Why it does not go on although it is on: its folder is not open (`folder`), or another stock's step runs (`turn`). */
export type AutoHold = "folder" | "turn" | null;

/** Its icons come from another place than the one that is open: a folder, or the database (2026-12-30). */
function awayWords(folder: string, database: boolean): Pick<AutoLine, "what" | "then"> {
  const ofDatabase = folder === PACKAGE_ROOT_NAME;
  if (database && ofDatabase) return { what: "Waits until the database is read", then: "it goes on by itself" };
  if (database) return { what: "Waits: it was turned on on 📁 Folders", then: "open ⏱ Auto upload and press Save, then it works from the database" };
  if (ofDatabase) return { what: "Waits for 🗄 Database", then: "it goes on when you switch back to it" };
  return { what: `Waits for the folder “${folder}”`, then: "it goes on when that folder is open in the Upload tab" };
}

function heldLine({ folder }: AutoSettings, hold: Exclude<AutoHold, null>): AutoLine {
  if (hold === "turn") return { clock: "", what: "Its turn comes next", then: "another stock is at work now" };
  return { clock: "", ...awayWords(folder, libraryMode() === "database") };
}

/** What its clock runs to when nothing is on its way: a look at the stock, or the upload itself. */
const nextWords = (stock: AutoStockId): string => `Next ${isDirect(stock) ? "upload to" : "look at"} ${autoSiteOf(stock).name}`;

/** Outside its times: what they are, and the clock to that. */
function closedLine(doc: AutoDoc, forecast: AutoForecast | null, now: number): AutoLine {
  const { stock, settings } = doc, times = settings.window === null ? "" : `Uploads only ${timesWords(settings.window)}. `;
  return { clock: autoClock(dueAt(doc, now) - now), what: `${times}${nextWords(stock)}`, then: addWords(doc, forecast) };
}

const UPLOADS = "Uploads as soon as nothing else runs";

function nextLine(doc: AutoDoc, forecast: AutoForecast | null, now: number): AutoLine {
  if (outsideTimes(doc, now)) return closedLine(doc, forecast, now);
  const { stock, state } = doc, due = dueAt(doc, now);
  const clock = due > now ? autoClock(due - now) : "", { name, short, tab } = autoSiteOf(stock);
  const at = (later: string, today: string, then: string): AutoLine => ({ clock, what: clock === "" ? today : later, then });
  switch (state.step) {
    case "check": return at(nextWords(stock), `Looking at ${name} now`, addWords(doc, forecast));
    case "upload": return { ...at(nextWords(stock), UPLOADS, addWords(doc, forecast)), ...(isDirect(stock) ? {} : { clock: "", what: UPLOADS }) };
    case "uploading": return { clock: "", what: "Uploading now", then: "see the bar at the top" };
    case "arrive": return at(`Next: ${short} submit`, `${short} submit now`, uploadedWords(state.sent, tab));
    case "submit": return at(`Next: ${short} submit`, `${short} submit now`, submitWords(doc));
  }
}

/** The line of a stock: a clock, what it runs to, and what happens then. While its clock runs, another stock's step holds nothing up. */
export function autoLine(doc: AutoDoc, forecast: AutoForecast | null, now: number, hold: AutoHold = null): AutoLine {
  const held = hold === "folder" || (hold === "turn" && dueAt(doc, now) <= now);
  return held ? heldLine(doc.settings, hold) : nextLine(doc, forecast, now);
}

const PHASES: Record<string, string> = { review: "Reading how many files are in review", new: "Reading how many files are in tab New", loading: "Reading the numbers of its tabs" };

/** The bar of the short look at a stock's two tabs. */
export function countsBarOf(p: AdobeProcess): AdobeBar {
  const phase = p.live?.phase ?? "opening", site = siteOf(p.job);
  const [title, say] = site.turn[phase] ?? [`Auto upload · looking at ${site.name}`, null];
  return { title, detail: PHASES[phase] ?? "Opening the browser", done: phase === "new" ? 1 : 0, total: 2, say };
}
