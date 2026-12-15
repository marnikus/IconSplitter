// actions/subtitleall.ts — "Apply to all selected" beside SUPPORTING TITLE
// (2026-12-15, user: "let the user override the supporting title of all
// selected artboards… if it is remembered but not shown, also replace").
// The stage's supporting title becomes the `subtitle` of every CHECKED artboard
// in view (the list head's "N checked"), as ONE undo step holding only those
// artboards (removal.ts `replaceSides`, like ↺ Template). Every artboard
// remembers its words, so one whose sheet has no banner takes them too — they
// show once a banner does — and is counted apart in the message.
import { checkedInView } from "../../lib/reviewselect";
import { artboardConfig, type FinalArtboard } from "../../lib/svgBuilder/artboards";
import { replaceSides } from "../../lib/svgBuilder/removal";
import type { BuilderActionContext, BuilderActions } from "../actiontypes";
import { visibleArtboards } from "../artboardview";
import type { BuilderModel } from "../model";
import { storeArtboards } from "./artboards";

/** As long as a stored artboard keeps (artboards.ts reads 140 characters). */
const SUBTITLE_MAX = 140;

export function subtitleAllActions(get: () => BuilderActionContext): Pick<BuilderActions, "applySubtitleToChecked"> {
  return { applySubtitleToChecked: () => applySubtitleToChecked(get()) };
}

/** The checked artboards in view: what the button counts and the action writes. */
export function subtitleScope(m: Pick<BuilderModel, "templates" | "templateSel" | "artboards" | "artboardFilter" | "artboardSel">): string[] {
  return checkedInView(visibleArtboards(m).map((a) => a.id), m.artboardSel.checked);
}

/** How many of them draw no banner now (their words are kept, not shown). */
function withoutBanner(ctx: BuilderActionContext, artboards: readonly FinalArtboard[]): number {
  return artboards.filter((a) => {
    const template = ctx.model.templates.find((t) => t.id === a.templateId);
    return template !== undefined && artboardConfig(template, a).banner.position === "none";
  }).length;
}

function applySubtitleToChecked(ctx: BuilderActionContext): void {
  const words = ctx.model.config.banner.subtitle.slice(0, SUBTITLE_MAX);
  const scope = subtitleScope(ctx.model);
  if (scope.length === 0) return ctx.say("Check the artboards in the Final artboards list first", true);
  const olds = ctx.model.artboards.filter((a) => scope.includes(a.id) && a.subtitle !== words);
  if (olds.length === 0) return ctx.say(`The ${scope.length} checked artboard${scope.length === 1 ? "" : "s"} already carry this supporting title`);
  const now = new Date().toISOString();
  const news = olds.map((a) => ({ ...a, subtitle: words, updated: now }));
  const { before, after } = replaceSides({ templates: ctx.model.templates, artboards: ctx.model.artboards }, olds, news);
  const hidden = withoutBanner(ctx, news);
  const label = `Supporting title set on ${news.length} artboard${news.length === 1 ? "" : "s"}`;
  storeArtboards(ctx, ctx.model.artboards.map((a) => news.find((n) => n.id === a.id) ?? a));
  ctx.hist?.push({ type: "builderArtboards", label, origin: "svgBuilder", ids: ["artboards"], before, after });
  ctx.say(hidden === 0 ? label : `${label} · ${hidden} without a banner keep it for when one is shown`);
}
