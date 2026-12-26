// CreativeRunNote.tsx — what an upload to Creative Market will do, in the confirmation (RULE 20):
// products are made in the user's shop, with these prices and this answer about AI.
import { CREATIVE_MOST, isCreative, listed } from "../lib/stockupload/creativemarket";
import { FILE_NAMES } from "../lib/stockupload/filegate";
import type { StockUploadPlan } from "../lib/stockupload/plan";
import CreativeTitlesNote from "./CreativeTitlesNote";
import { loadCreativeSettings } from "./creativesettings";
import { products } from "./creativewords";

export default function CreativeRunNote({ plan }: { plan: StockUploadPlan }) {
  const stock = plan.targets.find(isCreative), mine = plan.tasks.filter((t) => t.targetId === stock?.id);
  if (mine.length === 0) return null;
  const s = loadCreativeSettings(), n = Math.min(CREATIVE_MOST, new Set(mine.map((t) => t.itemId)).size);
  const inside = [...new Set(mine.map((t) => t.format))].filter((format, _k, all) => format !== "zip" || all.length === 1);
  const ids = new Set(mine.map((t) => t.itemId)), rows = plan.selectedRows.filter((row) => ids.has(row.id)).slice(0, CREATIVE_MOST);
  return <>
    <p className="svg-warning" data-testid="stock-creative-note"><span>
      Creative Market: {products(n)}, one per item, {n === 1 ? "is" : "are"} made in your shop: {s.finish === "publish" ? <b>published, on sale at once</b> : <b>saved as draft, not on sale</b>}.
      {" "}Each has one ZIP with {listed(inside.map((format) => FILE_NAMES[format]))}, and two previews: as it is, and on white. Icons › {s.subcategory}. Personal ${s.personal}, Commercial ${s.commercial}, Extended Commercial ${s.extended}. Generative AI used: {s.ai === "yes" ? "Yes" : "No"}.
      {" "}A browser window opens: sign in there if it asks.
    </span></p>
    <CreativeTitlesNote items={rows} />
  </>;
}
