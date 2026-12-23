// autowords.ts — ⏱ Auto upload in words: the clock, what comes next and what it may
// add, and the bar while it looks at Adobe. Pure.

import type { AdobeProcess } from "./adoberun";
import { files, type AdobeBar } from "./adobewords";
import { ADOBE_SITE } from "./runsites";
import type { AutoDoc } from "./automodel";

/** What the factory would send now. */
export interface AutoForecast { name: string; icons: number; files: number; /** Why nothing can go. */ problem: string | null }

/** "0:42:10" */
export function autoClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

export const icons = (n: number): string => `${n} ${n === 1 ? "icon" : "icons"}`;

function addWords(below: number, forecast: AutoForecast | null): string {
  if (forecast === null) return "";
  if (forecast.problem !== null) return `cannot add anything now: ${forecast.problem}`;
  return `fewer than ${files(below)} in review: adds ${files(forecast.files)} (${icons(forecast.icons)}) with “${forecast.name}”`;
}

export interface AutoLine { clock: string; what: string; then: string }

const uploadedWords = (n: number): string => `${files(n)} ${n === 1 ? "was" : "were"} uploaded; once they are in tab New, everything there is submitted`;

/** The line of the Upload tab: a clock, what it runs to, and what happens then. */
export function autoLine({ state, settings }: AutoDoc, forecast: AutoForecast | null, now: number): AutoLine {
  const clock = state.nextAt > now ? autoClock(state.nextAt - now) : "";
  const at = (later: string, today: string, then: string): AutoLine => ({ clock, what: clock === "" ? today : later, then });
  switch (state.step) {
    case "check": return at("Next look at Adobe Stock", "Looking at Adobe Stock now", addWords(settings.below, forecast));
    case "upload": return { clock: "", what: "Uploads as soon as nothing else runs", then: addWords(settings.below, forecast) };
    case "uploading": return { clock: "", what: "Uploading now", then: "see the bar at the top" };
    case "arrive": return at("Next: Adobe submit", "Adobe submit now", uploadedWords(state.sent));
    case "submit": return at("Next: Adobe submit", "Adobe submit now", "everything in tab New is submitted; until then nothing is added");
  }
}

const PHASES: Record<string, string> = { review: "Reading how many files are in review", new: "Reading how many files are in tab New" };

/** The bar of the short look at Adobe's two tabs. */
export function countsBarOf(p: AdobeProcess): AdobeBar {
  const phase = p.live?.phase ?? "opening";
  const [title, say] = ADOBE_SITE.turn[phase] ?? ["Auto upload · looking at Adobe Stock", null];
  return { title, detail: PHASES[phase] ?? "Opening the browser", done: phase === "new" ? 1 : 0, total: 2, say };
}
