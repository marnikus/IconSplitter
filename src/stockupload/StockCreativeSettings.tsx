// StockCreativeSettings.tsx — Creative Market in the stock panel, in the place of an address and a
// password: the answers every product gets, and how it is finished. What differs from product to
// product comes from the icon's or artboard's metadata and files.
import { useId } from "react";
import { CREATIVE_MOST_DPI, CREATIVE_SUBCATEGORIES, type CreativeSettings } from "../lib/stockupload/creativemarket";
import { saveCreativeSettings, useCreativeSettings } from "./creativesettings";
import StockCreativePlace from "./StockCreativePlace";
import StockCreativePrices, { WholeField } from "./StockCreativePrices";

interface FieldProps { s: CreativeSettings; set: (patch: Partial<CreativeSettings>) => void }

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
      <label className="svg-field">
        <span className="svg-label">DPI</span>
        <WholeField label="DPI" id="dpi" value={s.dpi} most={CREATIVE_MOST_DPI} fits={(n) => Number.isInteger(n) && n >= 1 && n <= CREATIVE_MOST_DPI} onValue={(dpi) => set({ dpi })} />
      </label>
    </div>
  );
}

/** `group`: the card may stand twice on the page, and each has its own two circles. */
function Finish({ s, set, group }: FieldProps & { group: string }) {
  const way = (finish: CreativeSettings["finish"], name: string, what: string) => (
    <label className="stock-adobe-choice">
      <input type="radio" name={group} data-testid={`stock-creative-finish-${finish}`} checked={s.finish === finish} onChange={() => set({ finish })} />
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
  const s = useCreativeSettings(), group = useId();
  const set = (patch: Partial<CreativeSettings>) => saveCreativeSettings({ ...s, ...patch });
  return (
    <fieldset className="stock-ftp-section stock-creative-section" data-testid="stock-creative-settings">
      <legend>Every product</legend>
      <ProductFields s={s} set={set} />
      <StockCreativePrices s={s} />
      <Finish s={s} set={set} group={group} />
      <StockCreativePlace s={s} set={set} group={group} />
      <small className="up-hint">One icon or artboard = one product. Title, description, tags, ZIP and two previews (as it is, and on white) come from it; its price goes by its number of icons. No password is saved here: you sign in once, in the window that opens.</small>
    </fieldset>
  );
}
