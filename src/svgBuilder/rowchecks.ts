// rowchecks.ts — the checks of the builder's two lists, Saved templates and Final artboards (2026-12-27, docs/current/sor/
// list-selection-filters.md): the same controls and gestures as every list tab (RULE 25), each changed check one undo step
// ("builderRows"). A step puts the CHECKS back and nothing else: the active row is what the stage shows, and undoing a check
// must not open another sheet. The mounted builder lends the applier, like artboardsundo.ts.
import { isRecord } from "../lib/isrecord";
import { drawRandomIds, randomSelectionMessage, randomSelectionPool } from "../lib/randomselect";
import { checkedInView, invertChecked, sameRowSelection, setChecked, toggleChecked, type RowSelection } from "../lib/reviewselect";
import { applySelectionPayload, selectionPayloads } from "../lib/selectiondelta";
import type { BuilderActionContext } from "./actiontypes";
import { visibleArtboards } from "./artboardview";
import type { BuilderModel } from "./model";

export type CheckedList = "templates" | "artboards";
export interface RowChecks {
  toggle: (id: string) => void;
  set: (ids: readonly string[], on: boolean) => void;
  selectVisible: () => void;
  uncheckVisible: () => void;
  invertVisible: () => void;
  /** Replace the checks with N random rows: of the checked ones when some are, else of every row shown. */
  selectRandom: (count: number) => void;
  deselectAll: () => void;
}
type Get = () => BuilderActionContext;

const selOf = (m: BuilderModel, list: CheckedList): RowSelection => (list === "templates" ? m.templateSel : m.artboardSel);
const patchOf = (list: CheckedList, sel: RowSelection): Partial<BuilderModel> => (list === "templates" ? { templateSel: sel } : { artboardSel: sel });
const everyId = (m: BuilderModel, list: CheckedList): string[] => m[list].map((row) => row.id);
const shownIds = (m: BuilderModel, list: CheckedList): string[] => (list === "templates" ? everyId(m, list) : visibleArtboards(m).map((a) => a.id));

/** A list's selection as it is from now on; a change of its checks is one step on the undo timeline. */
export function writeRowSelection(ctx: BuilderActionContext, list: CheckedList, after: RowSelection, label: string): void {
  const before = selOf(ctx.model, list);
  if (sameRowSelection(before, after)) return;
  ctx.dispatch(patchOf(list, after));
  if (sameRowSelection({ ...before, active: null, anchor: null }, { ...after, active: null, anchor: null })) return;
  const step = selectionPayloads(before, after);
  ctx.hist?.push({ type: "builderRows", label, origin: "svgBuilder", ids: step.ids, before: { ...step.before, list }, after: { ...step.after, list } });
}

export function rowChecks(get: Get, list: CheckedList): RowChecks {
  const change = (label: string, next: (checked: readonly string[], shown: string[]) => string[]): number => {
    const ctx = get(), sel = selOf(ctx.model, list), checked = next(sel.checked, shownIds(ctx.model, list));
    writeRowSelection(ctx, list, { ...sel, checked }, label);
    return checked.length;
  };
  return {
    toggle: (id) => void change(`Toggle one of the ${list}`, (checked) => toggleChecked(checked, id)),
    set: (ids, on) => void change(on ? `Select ${list}` : `Deselect ${list}`, (checked) => setChecked(checked, ids, on)),
    selectVisible: () => void change(`Select visible ${list}`, (checked, shown) => setChecked(checked, shown, true)),
    uncheckVisible: () => void change(`Deselect visible ${list}`, (checked, shown) => setChecked(checked, shown, false)),
    invertVisible: () => void change(`Invert selected ${list}`, invertChecked),
    deselectAll: () => void change(`Deselect all ${list}`, () => []),
    selectRandom: (count) => {
      const drawn = change(`Select random ${list}`, (checked, shown) => drawRandomIds(randomSelectionPool(shown, checkedInView(shown, checked)), count));
      get().say(randomSelectionMessage(drawn));
    },
  };
}

/** Undo / redo of a step: rows that are gone by now stay out. */
export function applyRowChecks(ctx: BuilderActionContext, value: unknown): boolean {
  if (!isRecord(value) || (value.list !== "templates" && value.list !== "artboards")) return false;
  const sel = selOf(ctx.model, value.list), next = applySelectionPayload(value, sel.checked);
  if (next === null) return false;
  const known = new Set(everyId(ctx.model, value.list));
  ctx.dispatch(patchOf(value.list, { ...sel, checked: next.filter((id) => known.has(id)) }));
  return true;
}

type Applier = (value: unknown) => boolean;
let applier: Applier | null = null;
export function bindRowChecksApplier(next: Applier): () => void {
  applier = next;
  return () => { if (applier === next) applier = null; };
}
export const applyBuilderRows = (value: unknown): boolean => applier?.(value) ?? false;
