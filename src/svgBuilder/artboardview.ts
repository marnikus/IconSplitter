// artboardview.ts — which final artboards the list shows (2026-11-13): those of
// the CHECKED templates, else of the active template; grouped in template order.
// Since 2026-12-08 narrowed by the list's filters (lib/svgBuilder/artboardfilter.ts):
// one result for the rows, the header checkbox, the gestures and the bulk scope — in the order picked beside them.
import { onDatabase } from "./sheetworld";
import { compareCreated, createdOrderOf, isCreatedSort, timeOf } from "../lib/createdtime";
import { compareIconCounts } from "../lib/iconcount";
import { checkedInView } from "../lib/reviewselect";
import { artboardProblem, DEFAULT_ARTBOARD_FILTER, isFilteringArtboards, matchesArtboard, type ArtboardFilter, type ArtboardSort } from "../lib/svgBuilder/artboardfilter";
import { cellsOn, iconsShown, idsOf } from "../lib/svgBuilder/artboardcells";
import type { FinalArtboard } from "../lib/svgBuilder/artboards";
import { getUploadNames } from "../upload/uploadnamestore";
import type { SheetTemplate } from "../lib/svgBuilder/templates";
import type { BuilderModel } from "./model";
import { isArtboardChanged, type ChangedView } from "./artboardchanged";

export interface ArtboardGroup { template: SheetTemplate; artboards: FinalArtboard[] }

type View = Pick<BuilderModel, "templates" | "templateSel" | "artboards"> & Partial<Pick<BuilderModel, "artboardFilter" | "discovery" | "libraryRepo">>;

export function shownTemplateIds(m: View): string[] {
  if (m.templateSel.checked.length > 0) return m.templates.filter((t) => m.templateSel.checked.includes(t.id)).map((t) => t.id);
  return m.templateSel.active !== null && m.templates.some((t) => t.id === m.templateSel.active) ? [m.templateSel.active] : [];
}

/** Every artboard of the shown templates, before the filters. */
function listedGroups(m: View): ArtboardGroup[] {
  const shown = new Set(shownTemplateIds(m));
  return m.templates.filter((t) => shown.has(t.id)).map((template) => ({
    template, artboards: m.artboards.filter((a) => a.templateId === template.id),
  }));
}

/** How many artboards the selected templates have, whatever the filters ("12 of 387 shown"). */
export function listedArtboardCount(m: View): number {
  return listedGroups(m).reduce((n, g) => n + g.artboards.length, 0);
}

/** How many artboards of the selected templates carry metadata that failed validation (the bar's ⚠ N invalid). */
export function invalidArtboardCount(m: View): number {
  return listedGroups(m).reduce((n, g) => n + g.artboards.filter((a) => a.metadata?.state === "invalid").length, 0);
}

type Counted = Partial<Pick<BuilderModel, "discovery">>;
type Passed = Counted & ChangedView;
const knownIn = (m: Counted): ReadonlySet<string> | null => (m.discovery == null ? null : idsOf(m.discovery.assets));

/** How many icons each artboard of the selected templates shows, whatever the filters (the Number of icons options). */
export function listedIconCounts(m: View): number[] {
  const known = knownIn(m);
  return listedGroups(m).flatMap((g) => g.artboards.map((a) => iconsShown(a, cellsOn(g.template, a), known)));
}

interface Ranker { numberOf: (t: SheetTemplate, a: FinalArtboard) => number | null; compare: (x: number | null, y: number | null) => number }

/** What a sort ranks by, all numbers: a problem's smallest is the worst; created = its own time (2026-12-29), none last both ways. */
function rankerOf(sort: Exclude<ArtboardSort, "template">, m: Counted): Ranker {
  if (isCreatedSort(sort)) return { numberOf: (_t, a) => timeOf(a.created), compare: (x, y) => compareCreated(x, y, createdOrderOf(sort)) };
  const known = knownIn(m), problems = sort === "problems", by = problems ? "icons-fewest" : sort;
  const numberOf = (t: SheetTemplate, a: FinalArtboard) => (problems ? artboardProblem(a, cellsOn(t, a)) : iconsShown(a, cellsOn(t, a), known));
  return { numberOf, compare: (x, y) => compareIconCounts(x, y, by) };
}

/** By the number of icons (2026-12-27), what has a problem first, or when it was created: inside each template, and the templates by their first artboard. The saved list keeps its order. */
function inOrder(groups: ArtboardGroup[], { sort }: ArtboardFilter, m: Counted): ArtboardGroup[] {
  if (sort === "template") return groups;
  const { numberOf, compare } = rankerOf(sort, m);
  const sorted = groups.map((g) => {
    const rows = g.artboards.map((a) => ({ a, n: numberOf(g.template, a) })).sort((x, y) => compare(x.n, y.n));
    return { n: rows[0]?.n ?? null, group: { template: g.template, artboards: rows.map((r) => r.a) } };
  });
  return sorted.sort((x, y) => compare(x.n, y.n)).map((s) => s.group);
}

/**
 * The groups the list draws. With a filter on, only the matching artboards, and a template with no match is not
 * drawn; with none, every shown template keeps its group — also an empty one, where ＋ Add artboard lives.
 */
export function artboardGroups(m: View): ArtboardGroup[] {
  const filter = m.artboardFilter ?? DEFAULT_ARTBOARD_FILTER;
  const groups = listedGroups(m);
  if (!isFilteringArtboards(filter)) return inOrder(groups, filter, m);
  const passes = passerOf(filter, m);
  return inOrder(groups.map((g) => ({ template: g.template, artboards: g.artboards.filter((a) => passes(g.template, a)) })).filter((g) => g.artboards.length > 0), filter, m);
}

/** Does an artboard of `template` pass the filters? One rule for the list and the stage strip. */
function passerOf(filter: ArtboardFilter, m: Passed): (template: SheetTemplate, a: FinalArtboard) => boolean {
  const names = getUploadNames(), known = knownIn(m), noFolder = onDatabase();
  return (template, a) => matchesArtboard(a, filter, { cells: cellsOn(template, a), known, uploadName: a.uploadName ?? names[a.id] ?? null, templateName: template.name,
    dbChanged: filter.changedOnly && isArtboardChanged(m, a), noFolder }); // noFolder: 🗄 Database searches no folder // ↻ Changed only (2026-12-30): asked only while ticked
}

/** The visible order the gestures (Shift range, arrows, header checkbox) use. */
export function visibleArtboards(m: View): FinalArtboard[] {
  return artboardGroups(m).flatMap((g) => g.artboards);
}

type StageView = Pick<BuilderModel, "editingTemplateId" | "editingArtboardId" | "artboards">;

/** The template the stage works on now (the edited one, else the open artboard's), if any. */
export function stageTemplateId(m: StageView): string | null {
  return m.editingTemplateId ?? m.artboards.find((a) => a.id === m.editingArtboardId)?.templateId ?? null;
}

export type StripView = StageView & Pick<BuilderModel, "templates"> & Partial<Pick<BuilderModel, "artboardFilter" | "prefs" | "discovery" | "libraryRepo">>;

/** Every artboard of a template, whatever the filters ("2 of 6" beside the strip's checkbox). */
export function templateArtboards(m: Pick<BuilderModel, "artboards">, templateId: string | null): FinalArtboard[] {
  return m.artboards.filter((a) => a.templateId === templateId);
}

/**
 * The artboards of `templateId` the stage strip draws and ↑ ↓ walk (2026-12-15): with "Filter previews" on
 * (`prefs.stripFiltered`) and a filter set, only those that pass the Final artboards filters — the open
 * artboard always stays, so the stage never loses its place — in the list's order. Otherwise every artboard of the template.
 */
export function stripArtboardsOf(m: StripView, templateId: string | null): FinalArtboard[] {
  const mine = templateArtboards(m, templateId);
  const template = m.templates.find((t) => t.id === templateId);
  const filter = m.artboardFilter ?? DEFAULT_ARTBOARD_FILTER;
  if (template === undefined || m.prefs?.stripFiltered !== true) return mine;
  const passes = isFilteringArtboards(filter) ? passerOf(filter, m) : () => true;
  return inOrder([{ template, artboards: mine.filter((a) => a.id === m.editingArtboardId || passes(template, a)) }], filter, m)[0].artboards;
}

/** The strip of the template the stage works on now. */
export function stripArtboards(m: StripView): FinalArtboard[] {
  return stripArtboardsOf(m, stageTemplateId(m));
}

/**
 * Every artboard a picture is drawn for (2026-11-26): the list's and the stage
 * strip's. A folder change empties the loaded icon texts and only these are read
 * again — a strip thumbnail missing here waited for its icons forever.
 */
export function previewedArtboards(m: View & StageView, wanted?: ReadonlySet<string>): FinalArtboard[] {
  const shown = visibleArtboards(m);
  const stage = stageTemplateId(m);
  const listed = new Set(shown.map((a) => a.id));
  const all = [...shown, ...m.artboards.filter((a) => a.templateId === stage && !listed.has(a.id))];
  // `wanted` (2026-12-16, previewdemand.ts): only the pictures mounted now — the first rows and those near the visible area
  return wanted === undefined ? all : all.filter((a) => wanted.has(a.id));
}

/**
 * What ✕ Remove in the Saved templates header takes (2026-11-22): the checked
 * templates (each with every artboard of it), else the checked artboards in view.
 */
export function removalScope(m: View & Pick<BuilderModel, "artboardSel">): { kind: "templates" | "artboards"; ids: string[] } {
  const templates = m.templates.filter((t) => m.templateSel.checked.includes(t.id)).map((t) => t.id);
  if (templates.length > 0) return { kind: "templates", ids: templates };
  return { kind: "artboards", ids: checkedInView(visibleArtboards(m).map((a) => a.id), m.artboardSel.checked) };
}
