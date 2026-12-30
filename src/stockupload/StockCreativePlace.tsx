// StockCreativePlace.tsx — where products are made (user, 2026-12-30: "create also an option for Creative Market … via
// plugin in Chrome"): in the app's own Chrome window, or through the plugin in the Chrome the user works with. ⇪ Upload, a
// factory and ⏱ Auto upload all follow it. With the plugin chosen it says whether it is there, and how to put it there; with
// nothing chosen it takes the plugin as soon as it is there (creativeway.ts).
import { useEffect, useState, type ReactNode } from "react";
import type { CreativeSettings } from "../lib/stockupload/creativemarket";
import { CHROME_PLUGINS, lookAtPlugin, type PluginLook } from "../lib/stockupload/creativeplugin";
import { takePlugin } from "./creativeway";
import { loadStockPrefs } from "./prefsstore";

const LOOK_MS = 3000;

/** Looks every few seconds while it is shown: the steps go by themselves once the plugin is in Chrome. */
function usePlugin(): PluginLook | null {
  const [look, setLook] = useState<PluginLook | null>(null);
  useEffect(() => {
    let on = true, timer: ReturnType<typeof setTimeout> | undefined;
    const again = async () => {
      const got = await lookAtPlugin(loadStockPrefs().bridgeUrl);
      if (!on) return;
      setLook((was) => (JSON.stringify(was) === JSON.stringify(got) ? was : got));
      timer = setTimeout(() => { void again(); }, LOOK_MS);
    };
    void again();
    return () => { on = false; clearTimeout(timer); };
  }, []);
  return look;
}

function Copy({ id, text }: { id: string; text: string }) {
  const [said, setSaid] = useState("⧉ Copy");
  const copy = () => { navigator.clipboard.writeText(text).then(() => setSaid("✓ Copied"), () => setSaid("Could not copy")); };
  return <><code>{text}</code> <button type="button" className="svg-btn" data-testid={`stock-creative-plugin-copy-${id}`} onClick={copy}>{said}</button></>;
}

function Steps({ place }: { place: string }) {
  return (
    <>
      <span>The plugin does not answer. Put it into your Chrome once:</span>
      <ol>
        <li>Open this address in Chrome: <Copy id="page" text={CHROME_PLUGINS} /></li>
        <li>Switch on <b>Developer mode</b> (top right).</li>
        <li>Press <b>Load unpacked</b> and choose: <Copy id="place" text={place} /></li>
      </ol>
      <span>Is it there already? Then open Chrome, and see that the plugin is switched on.</span>
    </>
  );
}

/** What is said of it, and the word a test and the style go by. */
function told(look: PluginLook | null): [state: string, said: ReactNode] {
  if (look === null) return ["looking", "Looking for the plugin…"];
  if (!look.ok) return ["none", `⚠ ${look.reason}`];
  if (look.state === "here") return ["here", "✓ The plugin in your Chrome is connected."];
  if (look.state === "old") return ["old", `The plugin is of an earlier version and renews itself. If this stays, press ↻ on it at ${CHROME_PLUGINS}.`];
  return ["away", <Steps key="steps" place={look.place} />];
}

function PluginNote() {
  const [state, said] = told(usePlugin());
  return <div className="stock-creative-plugin" data-testid="stock-creative-plugin" data-state={state} role="status">{said}</div>;
}

/** Nothing chosen yet: looks for the plugin, and shows nothing. */
function PluginFinder() {
  const look = usePlugin();
  useEffect(() => { takePlugin(look); }, [look]);
  return null;
}

/** `group`: the card may stand twice on the page, and each has its own two circles. */
export default function StockCreativePlace({ s, set, group }: { s: CreativeSettings; set: (patch: Partial<CreativeSettings>) => void; group: string }) {
  const way = (by: CreativeSettings["by"], name: string, what: string) => (
    <label className="stock-adobe-choice">
      <input type="radio" name={`${group}-by`} data-testid={`stock-creative-by-${by}`} checked={(s.by ?? "window") === by} onChange={() => set({ by })} />
      <span><b>{name}</b> {what}</span>
    </label>
  );
  return (
    <div className="stock-shutter-how" data-testid="stock-creative-by">
      {way("window", "The app’s own window:", "a separate Chrome opens, with its own sign-in.")}
      {way("plugin", "Your own Chrome:", "a plugin makes the products in the Chrome you work with, where you are signed in.")}
      {s.by === "plugin" && <PluginNote />}
      {s.by === null && <PluginFinder />}
    </div>
  );
}
