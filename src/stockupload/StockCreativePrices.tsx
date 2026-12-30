// StockCreativePrices.tsx — what a product costs on Creative Market, by its number of icons (user, 2026-12-30): one price
// for all, and under it a row for sheets from so many icons on. Part of the answers in StockCreativeSettings.tsx.
import { useState } from "react";
import { CREATIVE_MOST_DOLLARS, inOrder, isFrom, isPrice, MOST_ICONS, nextPriceRow, type CreativePrices, type PriceRow } from "../lib/stockupload/creativeprices";
import type { CreativeSettings } from "../lib/stockupload/creativemarket";
import { useOptionalHistory } from "../state/HistoryProvider";
import { addPriceRow, movePriceRow, removePriceRow } from "./creativepriceactions";
import { saveCreativeSettings } from "./creativesettings";

const LICENCES: ReadonlyArray<[keyof CreativePrices, string]> = [["personal", "Personal"], ["commercial", "Commercial"], ["extended", "Extended"]];

/** Takes only what `fits`; anything else is not kept, and the field shows the kept number again. `late` = when the field is left. */
export function WholeField({ id, label, value, most, fits, late = false, onValue }: {
  id: string; label: string; value: number; most: number; fits: (n: number) => boolean; late?: boolean; onValue: (n: number) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const take = (text: string) => { const n = Number(text); if (text.trim() !== "" && fits(n) && n !== value) onValue(n); };
  return (
    <input className="svg-input" type="number" min={1} max={most} step={1} aria-label={label} data-testid={`stock-creative-${id}`} value={typed ?? String(value)}
      onChange={(e) => { setTyped(e.target.value); if (!late) take(e.target.value); }}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      onBlur={() => { if (late && typed !== null) take(typed); setTyped(null); }} />
  );
}

/** `name` = for the ids of its fields; "" = the price for all. */
function PriceCells({ name, icons, prices, set }: { name: string; icons: string; prices: CreativePrices; set: (patch: Partial<CreativePrices>) => void }) {
  return LICENCES.map(([key, licence]) => (
    <td key={key}><WholeField id={`${key}${name}`} label={`${licence}, dollars, ${icons}`} value={prices[key]} most={CREATIVE_MOST_DOLLARS} fits={isPrice} onValue={(n) => set({ [key]: n })} /></td>
  ));
}

function RowOf({ s, row, next }: { s: CreativeSettings; row: PriceRow; next: PriceRow | undefined }) {
  const hist = useOptionalHistory(), { from } = row, to = next === undefined ? "icons up" : `to ${next.from - 1} icons`;
  const set = (patch: Partial<CreativePrices>) => saveCreativeSettings({ ...s, priceRows: s.priceRows.map((other) => (other.from === from ? { ...other, ...patch } : other)) });
  return (
    <tr>
      <th scope="row">From <WholeField id={`from-${from}`} label="From this number of icons" value={from} most={MOST_ICONS} fits={isFrom} late onValue={(n) => movePriceRow(hist, from, n)} /> {to}</th>
      <PriceCells name={`-${from}`} icons={`from ${from} icons`} prices={row} set={set} />
      <td><button type="button" className="svg-btn tiny" data-testid={`stock-creative-price-remove-${from}`} aria-label={`Remove the price from ${from} icons`} title="Removes this price (Undo brings it back)" onClick={() => removePriceRow(hist, from)}>✕</button></td>
    </tr>
  );
}

export default function StockCreativePrices({ s }: { s: CreativeSettings }) {
  const hist = useOptionalHistory(), rows = inOrder(s.priceRows), base = rows.length === 0 ? "Any number of icons" : `Fewer than ${rows[0].from} icons`;
  return (
    <div className="stock-creative-prices">
      <table data-testid="stock-creative-prices">
        <thead><tr><th scope="col">Icons in the sheet</th>{LICENCES.map(([key, licence]) => <th key={key} scope="col">{licence}, $</th>)}<td /></tr></thead>
        <tbody>
          <tr><th scope="row">{base}</th><PriceCells name="" icons={base} prices={s} set={(patch) => saveCreativeSettings({ ...s, ...patch })} /><td /></tr>
          {rows.map((row, k) => <RowOf key={row.from} s={s} row={row} next={rows[k + 1]} />)}
        </tbody>
      </table>
      <button type="button" className="svg-btn tiny" data-testid="stock-creative-price-add" title="Another price for sheets with more icons" disabled={nextPriceRow(s) === null} onClick={() => addPriceRow(hist)}>+ Price for larger sheets</button>
    </div>
  );
}
