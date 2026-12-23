// StockAdobeAnswers.tsx — what an Adobe submit answers for every file, and Adobe's
// own statements it agrees to in the user's name. Shared by the submit window and
// ⏱ Auto upload: one set of answers, remembered in adobesettings.ts.
import { useState } from "react";
import { ADOBE_CATEGORIES, ADOBE_STATEMENTS } from "../lib/stockupload/adobecategories";
import { loadAdobeSettings, saveAdobeSettings, type AdobeSettings } from "./adobesettings";

export function useAdobeAnswers() {
  const [settings, setSettings] = useState(loadAdobeSettings);
  const set = (patch: Partial<AdobeSettings>) => { const next = { ...settings, ...patch }; setSettings(next); saveAdobeSettings(next); };
  return { settings, set };
}

export function AdobeAnswers({ settings, set }: ReturnType<typeof useAdobeAnswers>) {
  return (
    <>
      <label className="svg-field stock-adobe-category">
        <span className="svg-label">Category for all files</span>
        <select className="svg-input" data-testid="stock-adobe-category" value={settings.category} onChange={(e) => set({ category: e.target.value })}>
          {ADOBE_CATEGORIES.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select>
      </label>
      <p className="svg-note">Recognizable people or property: <b>No</b> for all files.</p>
      <label className="stock-adobe-choice">
        <input type="checkbox" data-testid="stock-adobe-ai" checked={settings.ai} onChange={(e) => set({ ai: e.target.checked })} />
        <span><b>Created with AI:</b> tick Adobe’s box “Created using generative AI tools” for all files. Off: files go without this mark; a file you ticked on Adobe yourself keeps it.</span>
      </label>
    </>
  );
}

export function AdobeTerms({ intro }: { intro: string }) {
  return (
    <div className="stock-adobe-terms" data-testid="stock-adobe-terms">
      <p>{intro}</p>
      <ul>{ADOBE_STATEMENTS.map((line) => <li key={line}>{line}</li>)}</ul>
    </div>
  );
}
