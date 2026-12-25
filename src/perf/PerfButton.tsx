// PerfButton.tsx — the top bar's performance button (2026-12-25, design: Figma "Top bar with the button";
// docs/current/sor/performance.md): the app's load now; red when the app overloads the PC, yellow when other programs do.
import { useCallback, useState, useSyncExternalStore } from "react";
import { valueText } from "./measures";
import { appMeter, type PerfView } from "./pagemeter";
import PerfDialog from "./PerfDialog";
import "./perf.css";

interface Face { tone: "calm" | "app" | "other" | "quiet"; words: Array<[text: string, strong: boolean]>; title: string }

export function faceOf({ status, live, reason }: PerfView): Face {
  if (status === "paused") return { tone: "quiet", words: [["Paused", false]], title: "The performance is not measured now. Click to see the numbers so far, or to go on." };
  if (status === "off") return { tone: "quiet", words: [["Not measured", false]], title: `The performance is not measured — ${reason}` };
  if (live === null) return { tone: "quiet", words: [["Performance", false]], title: "How hard the app works, and what it does to this PC" };
  const over = live.overload;
  if (over !== null) {
    const part = over.part === "cpu" ? "processor" : "graphics card", app = over.app === null ? [] : [[over.byApp ? "app" : "app only", false], [`${over.app}%`, true]] as Face["words"];
    return { tone: over.byApp ? "app" : "other", words: [["PC overloaded", true], ...app], title: `The ${part} works at ${over.load}% — ${over.byApp ? "the app takes most of it" : "other programs are the reason"}. Click for the details.` };
  }
  return { tone: "calm", words: [["App", true], ["CPU", false], [valueText(live.app.cpu, "percent"), true], ["GPU", false], [valueText(live.app.gpu, "percent"), true]], title: "How hard the app works now. Click for all measures over time." };
}

export default function PerfButton() {
  const [open, setOpen] = useState(false), close = useCallback(() => setOpen(false), []);
  const face = faceOf(useSyncExternalStore(appMeter.subscribe, appMeter.view));
  return <>
    <button type="button" className={`perf-button is-${face.tone}`} data-testid="perf-button" title={face.title} aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M1 8h3l2-5 3.5 10L12 8h3" /></svg>
      {face.words.map(([text, strong], i) => (strong ? <b key={i}>{text}</b> : <span key={i}>{text}</span>))}
    </button>
    {open && <PerfDialog onClose={close} />}
  </>;
}
