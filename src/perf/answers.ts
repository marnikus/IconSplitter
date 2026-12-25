// perf/answers.ts — the three answers on top of the performance popup (2026-12-25, docs/current/sor/performance.md):
// how hard the app works now, whether the chosen update made it stronger or weaker, how the PC's week was.
import type { PerfCompare, PerfOverload } from "./client";
import { judgedChanges, valueText } from "./measures";
import type { PerfView } from "./pagemeter";
import { lengthText, momentText } from "./when";

export interface Answer { tone: "good" | "bad" | "warn" | "plain"; title: string; text: string }

const MEDIUM = 30, HEAVY = 60;
/** Less than this on one side of an update says nothing yet. */
const ENOUGH_MINUTES = 60;

export function nowAnswer(status: PerfView["status"], app: { cpu: number | null; gpu: number | null } | null): Answer {
  if (status === "paused") return { tone: "plain", title: "Paused", text: "Nothing is measured until you press Resume." };
  if (status === "off") return { tone: "plain", title: "Not measured", text: "The helper is needed for this." };
  if (status === "starting" || app === null) return { tone: "plain", title: "Measuring…", text: "The first numbers take a few seconds." };
  if (app.cpu === null) return { tone: "plain", title: "Looking for the app’s tab", text: "Its own numbers start as soon as it is found. The whole PC is measured already." };
  const load = Math.max(app.cpu, app.gpu ?? 0), gpu = app.gpu === null ? "" : ` and ${valueText(app.gpu, "percent")} of the graphics card`;
  const text = `It uses ${valueText(app.cpu, "percent")} of the processor${gpu}.`;
  if (load < MEDIUM) return { tone: "good", title: "Light load", text };
  return load < HEAVY ? { tone: "warn", title: "Medium load", text } : { tone: "bad", title: "Heavy load", text };
}

/** "6 measures are better, 2 are the same, 1 is worse." — only what there is. */
function countsText(better: number, same: number, worse: number): string {
  const said = ([[better, "better"], [same, "the same"], [worse, "worse"]] as const).filter(([n]) => n > 0);
  return `${said.map(([n, word], i) => `${n}${i === 0 ? ` measure${n === 1 ? "" : "s"}` : ""} ${n === 1 ? "is" : "are"} ${word}`).join(", ")}.`;
}

export function updateAnswer(c: PerfCompare | null): Answer {
  if (c === null) return { tone: "plain", title: "No update yet", text: "The next update of the app is compared with the time before it." };
  if (c.minutes < ENOUGH_MINUTES) {
    return { tone: "plain", title: "Too early to say", text: `Only ${c.minutes} minute${c.minutes === 1 ? "" : "s"} of work are measured on one side of it. It takes an hour.` };
  }
  const changes = judgedChanges(c.before, c.after, c.jobs), count = (way: string) => changes.filter((x) => x.way === way).length;
  const [better, same, worse] = [count("lower"), count("same"), count("higher")];
  if (better + same + worse === 0) return { tone: "plain", title: "Too early to say", text: "The app itself is not measured on both sides of it yet." };
  const text = countsText(better, same, worse);
  if (better > worse) return { tone: "good", title: "It got stronger", text };
  return worse > better ? { tone: "bad", title: "It got weaker", text } : { tone: "plain", title: "It stayed the same", text };
}

const PART = { cpu: "processor", gpu: "graphics card" };
const longest = (list: readonly PerfOverload[]): PerfOverload => list.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a));
const spanText = (o: PerfOverload): string => `${PART[o.part]}, ${momentText(o.from)}, ${lengthText(o.to - o.from)}`;

export function weekAnswer(week: readonly PerfOverload[]): Answer {
  if (week.length === 0) return { tone: "good", title: "Never overloaded", text: "The processor and the graphics card stayed under 90%." };
  const byApp = week.filter((o) => o.byApp), title = week.length === 1 ? "Overloaded once" : `Overloaded ${week.length} times`;
  if (byApp.length === 0) return { tone: "warn", title, text: `The app did not cause ${week.length === 1 ? "it" : "any. The longest"}: ${spanText(longest(week))}.` };
  return { tone: "warn", title, text: `The app caused ${week.length === 1 ? "it" : `${byApp.length} of them`}: ${spanText(longest(byApp))}.` };
}
