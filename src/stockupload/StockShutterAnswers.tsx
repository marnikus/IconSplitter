// StockShutterAnswers.tsx — what the robot gives every file on Shutterstock (the category)
// and how it works the page. Shared by the submit window and ⏱ Auto upload: one set of
// answers, remembered in shuttersettings.ts.
import { useState } from "react";
import { SHUTTER_CATEGORIES } from "../lib/stockupload/shutterstock";
import { loadShutterSettings, saveShutterSettings, type ShutterSettings } from "./shuttersettings";

export function useShutterAnswers() {
  const [settings, setSettings] = useState(loadShutterSettings);
  const set = (patch: Partial<ShutterSettings>) => { const next = { ...settings, ...patch }; setSettings(next); saveShutterSettings(next); };
  return { settings, set };
}
type ShutterAnswerState = ReturnType<typeof useShutterAnswers>;

/** Two ways to do the same steps (user, 2026-12-23: "add this as second option … vision submission"). */
function How({ settings, set }: ShutterAnswerState) {
  const way = (vision: boolean, id: string, name: string, text: string) => (
    <label className="stock-adobe-choice">
      <input type="radio" name="stock-shutter-how" data-testid={`stock-shutter-how-${id}`} checked={settings.vision === vision} onChange={() => set({ vision })} />
      <span><b>{name}</b> {text}</span>
    </label>
  );
  return (
    <fieldset className="stock-shutter-how" data-testid="stock-shutter-how">
      <legend className="svg-label">How the robot works the page</legend>
      {way(false, "code", "Page code:", "finds the fields and buttons in the page’s code. Fast.")}
      {way(true, "vision", "Vision:", "looks at the page like you do: recognizes the texts and clicks with its own mouse; yours stays free. The recognition is done by Windows on this computer. Slower. Other windows may cover it.")}
    </fieldset>
  );
}

export function ShutterAnswers({ settings, set }: ShutterAnswerState) {
  return (
    <>
      <label className="svg-field stock-adobe-category">
        <span className="svg-label">Category for files without one</span>
        <select className="svg-input" data-testid="stock-shutter-category" value={settings.category} onChange={(e) => set({ category: e.target.value })}>
          {SHUTTER_CATEGORIES.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
      <How settings={settings} set={set} />
    </>
  );
}
