// actions/restoreicons.ts — after each scan, artboards that were emptied get
// their icons back from the icons' export records (2026-11-30,
// lib/svgBuilder/restoreicons.ts). Stored at once and said once; the open
// artboard is shown again with its icons.
import { restoredFromUsage } from "../../lib/svgBuilder/restoreicons";
import { padEmpty } from "../../lib/svgBuilder/slots";
import type { BuilderActionContext } from "../actiontypes";
import { saveArtboards } from "../artboardstore";

export function restoreEmptied(ctx: BuilderActionContext): void {
  const usage = ctx.discovery?.usage;
  if (usage === undefined || usage.size === 0) return;
  const out = restoredFromUsage(ctx.model.artboards, usage);
  if (out.restored === 0) return;
  ctx.dispatch({ artboards: out.artboards });
  saveArtboards(out.artboards);
  const open = out.artboards.find((a) => a.id === ctx.model.editingArtboardId);
  if (open !== undefined && open !== ctx.model.artboards.find((a) => a.id === open.id)) ctx.setCheckedQuiet(padEmpty(open.placedIds, ctx.layout.capacity));
  ctx.say(`Icons restored on ${out.restored} artboard(s) from their export records — the cell order is by name; arrange them again where it matters`);
}
