// CreativeRunNote.tsx — what an upload to Creative Market will do, in the confirmation (RULE 20):
// products are made in the user's shop, with these prices (by the number of icons) and this answer about AI.
import { useEffect } from "react";
import { CREATIVE_MOST, isCreative, listed } from "../lib/stockupload/creativemarket";
import { priceGroups, pricesText } from "../lib/stockupload/creativeprices";
import { FILE_NAMES } from "../lib/stockupload/filegate";
import { itemIconCount } from "../lib/stockupload/itemstyle";
import type { StockUploadPlan } from "../lib/stockupload/plan";
import type { ExportedItem } from "../lib/stockupload/types";
import CreativeTitlesNote from "./CreativeTitlesNote";
import type { CreativeSettings } from "../lib/stockupload/creativemarket";
import { useCreativeSettings } from "./creativesettings";
import { creativeWay } from "./creativeway";
import { products } from "./creativewords";
import { loadStockPrefs } from "./prefsstore";

/** One price for all products as one sentence; else each with the products it is for. */
function pricesOf(s: CreativeSettings, rows: readonly ExportedItem[]): string {
  const groups = priceGroups(s, rows.map(itemIconCount));
  if (groups.length === 1) return pricesText(groups[0].prices);
  return groups.map((g) => `${products(g.products)} with ${g.icons}: ${pricesText(g.prices)}`).join("; ");
}

export default function CreativeRunNote({ plan }: { plan: StockUploadPlan }) {
  const s = useCreativeSettings();
  useEffect(() => { void creativeWay(loadStockPrefs().bridgeUrl); }, []); // what it says is what the run will do
  const stock = plan.targets.find(isCreative), mine = plan.tasks.filter((t) => t.targetId === stock?.id);
  if (mine.length === 0) return null;
  const n = Math.min(CREATIVE_MOST, new Set(mine.map((t) => t.itemId)).size);
  const inside = [...new Set(mine.map((t) => t.format))].filter((format, _k, all) => format !== "zip" || all.length === 1);
  const ids = new Set(mine.map((t) => t.itemId)), rows = plan.selectedRows.filter((row) => ids.has(row.id)).slice(0, CREATIVE_MOST);
  return <>
    <p className="svg-warning" data-testid="stock-creative-note"><span>
      Creative Market: {products(n)}, one per item, {n === 1 ? "is" : "are"} made in your shop: {s.finish === "publish" ? <b>published, on sale at once</b> : <b>saved as draft, not on sale</b>}.
      {" "}Each has one ZIP with {listed(inside.map((format) => FILE_NAMES[format]))}, and two previews: as it is, and on white. Icons › {s.subcategory}. {pricesOf(s, rows)}. Generative AI used: {s.ai === "yes" ? "Yes" : "No"}.
      {" "}{s.by === "plugin" ? "The plugin opens a window in your own Chrome: leave it open until the end, and sign in there if it asks." : "A browser window opens: sign in there if it asks."}
    </span></p>
    <CreativeTitlesNote items={rows} />
  </>;
}
