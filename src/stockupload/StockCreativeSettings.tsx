// StockCreativeSettings.tsx — Creative Market in the stock panel, in the place of an address and a
// password: the answers every product gets, and how it is finished. What differs from product to
// product comes from the icon's or artboard's metadata and files.
import { useState } from "react";
import { CREATIVE_MOST_DOLLARS, CREATIVE_MOST_DPI, CREATIVE_SUBCATEGORIES, type CreativeSettings } from "../lib/stockupload/creativemarket";
import { loadCreativeSettings, saveCreativeSettings } from "./creativesettings";

interface FieldProps { s: CreativeSettings; set: (patch: Partial<CreativeSettings>) => void }

/** Takes whole numbers from 1 to `most`; anything else is not kept, and the field shows the kept one again. */
function NumberField({ label, id, value, most = CREATIVE_MOST_DOLLARS, onValue }: { label: string; id: string; value: number; most?: number; onValue: (n: number) => void }) {
  const [typed, setTyped] = useState(String(value));
  return (
    <label className="svg-field">
      <span className="svg-label">{label}</span>
      <input className="svg-input" type="number" min={1} max={most} step={1} data-testid={`stock-creative-${id}`} value={typed}
        onChange={(e) => { setTyped(e.target.value); const n = Number(e.target.value); if (Number.isInteger(n) && n >= 1 && n <= most) onValue(n); }}
        onBlur={() => setTyped(String(value))} />
    </label>
  );
}

function ProductFields({ s, set }: FieldProps) {
  return (
    <div className="stock-connection-grid">
      <label className="svg-field">
        <span className="svg-label">Category: Icons ›</span>
        <select className="svg-input" data-testid="stock-creative-subcategory" value={s.subcategory} onChange={(e) => set({ subcategory: e.target.value })}>
          {CREATIVE_SUBCATEGORIES.map((name) => <option key={name}>{name}</option>)}
        </select>
      </label>
      <label className="svg-field">
        <span className="svg-label">Generative AI used?</span>
        <select className="svg-input" data-testid="stock-creative-ai" value={s.ai ?? ""} onChange={(e) => set({ ai: e.target.value === "" ? null : e.target.value as "yes" | "no" })}>
          <option value="">Choose…</option><option value="no">No</option><option value="yes">Yes</option>
        </select>
      </label>
      <NumberField label="DPI" id="dpi" value={s.dpi} most={CREATIVE_MOST_DPI} onValue={(dpi) => set({ dpi })} />
      <NumberField label="Personal, $" id="personal" value={s.personal} onValue={(personal) => set({ personal })} />
      <NumberField label="Commercial, $" id="commercial" value={s.commercial} onValue={(commercial) => set({ commercial })} />
      <NumberField label="Extended, $" id="extended" value={s.extended} onValue={(extended) => set({ extended })} />
    </div>
  );
}

function Finish({ s, set }: FieldProps) {
  const way = (finish: CreativeSettings["finish"], name: string, what: string) => (
    <label className="stock-adobe-choice">
      <input type="radio" name="stock-creative-finish" data-testid={`stock-creative-finish-${finish}`} checked={s.finish === finish} onChange={() => set({ finish })} />
      <span><b>{name}</b> {what}</span>
    </label>
  );
  return (
    <div className="stock-shutter-how">
      {way("publish", "Publish:", "each product goes on sale without another question.")}
      {way("draft", "Save as draft:", "you look at each product there and press Publish yourself.")}
    </div>
  );
}

export default function StockCreativeSettings() {
  const [s, setS] = useState(loadCreativeSettings);
  const set = (patch: Partial<CreativeSettings>) => { const next = { ...s, ...patch }; setS(next); saveCreativeSettings(next); };
  return (
    <fieldset className="stock-ftp-section stock-creative-section" data-testid="stock-creative-settings">
      <legend>Every product</legend>
      <ProductFields s={s} set={set} />
      <Finish s={s} set={set} />
      <small className="up-hint">One icon or artboard = one product. Title, description, tags, ZIP and two previews (as it is, and on white) come from it. No password is saved here: you sign in once, in the browser window that opens.</small>
    </fieldset>
  );
}
