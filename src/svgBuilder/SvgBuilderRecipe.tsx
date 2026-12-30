// SvgBuilderRecipe.tsx — the reference "Selection recipe" card: Similar /
// Random / Filtered, the mode's own controls, "Reshuffle N icons" and its caption.
import { RANGES } from "../lib/svgBuilder/ranges";
import { recipeCaption } from "../lib/svgBuilder/selection";
import type { SelectionMode } from "../lib/svgBuilder/types";
import { Field, Segmented, Slider, type SegOption } from "./SvgBuilderFields";
import { recipeNow } from "./actions/selection";
import type { BuilderApi } from "./useSvgBuilder";

const MODES: readonly SegOption<SelectionMode>[] = [
  { value: "similar", label: "⁂ Similar" }, { value: "random", label: "⤨ Random" }, { value: "filtered", label: "▽ Filtered" },
];

export default function SvgBuilderRecipe({ b }: { b: BuilderApi }) {
  return <section className="bld-recipe" data-testid="builder-recipe" aria-label="Selection recipe">
    <div className="svg-field-label"><span>Selection recipe</span></div>
    <Segmented label="Selection mode" value={b.recipe.mode} testid="builder-recipe-mode" options={MODES}
      onChange={(mode) => b.actions.setRecipe({ mode })} />
    {b.recipe.mode === "similar" && <SimilarPane b={b} />}
    {b.recipe.mode === "filtered" && <FilteredPane b={b} />}
    {b.recipe.mode === "random" && <p className="bld-hint" data-testid="builder-random-note">
      A seeded draw from all {b.assets.length} glyphs. Same seed, same sheet.</p>}
    <button type="button" className="svg-btn primary bld-wide" data-testid="builder-reshuffle-recipe" disabled={b.assets.length === 0}
      onClick={b.actions.reshuffle}>↻ Reshuffle {b.layout.capacity} icons</button>
    <p className="bld-caption" data-testid="builder-recipe-caption">{recipeCaption(recipeNow(b.libraryRepo, b.listView, b.recipe))}</p>
  </section>;
}

function SimilarPane({ b }: { b: BuilderApi }) {
  const pending = b.indexStats.pending;
  return <>
    <Field label="Reference"><p className="bld-reference" data-testid="builder-reference">{referenceText(b)}</p></Field>
    <Slider label="Similarity" value={b.recipe.threshold} range={RANGES.threshold} testid="builder-threshold"
      display={`≥ ${b.recipe.threshold}%`} onChange={(threshold) => b.actions.setRecipe({ threshold })} />
    <WeightControl b={b} />
    {pending > 0 && <p className="bld-hint bld-warn" data-testid="builder-similar-unindexed">
      {pending} icon{pending === 1 ? " is" : "s are"} not indexed and cannot be matched — run Icons indexing.</p>}
  </>;
}

/** Look alike (image vector) ◀▶ Mean alike (text vector): one slider, shown as a split percentage bar. */
function WeightControl({ b }: { b: BuilderApi }) {
  const text = b.recipe.textWeight;
  return <div className="bld-weight" data-testid="builder-weight">
    <div className="svg-field-label"><span>Look alike ◀▶ Mean alike</span></div>
    <div className="bld-weight-bar" aria-hidden="true">
      <span className="bld-weight-image" style={{ width: `${100 - text}%` }} />
      <span className="bld-weight-text" style={{ width: `${text}%` }} />
    </div>
    <input type="range" className="bld-range" data-testid="builder-text-weight" aria-label="Mean alike share (text vector) in percent"
      min={RANGES.textWeight.min} max={RANGES.textWeight.max} step={RANGES.textWeight.step} value={text}
      onChange={(e) => b.actions.setRecipe({ textWeight: Number(e.target.value) })} />
    <div className="bld-weight-legend">
      <span data-testid="builder-weight-image">{100 - text}% look alike</span>
      <span data-testid="builder-weight-text">{text}% mean alike</span>
    </div>
    <p className="bld-hint">Look alike = image vector (shape, style). Mean alike = text vector (title, description, tags).</p>
  </div>;
}

/** Who the sheet is compared against: locked icons, else the first placed icon. */
function referenceText(b: BuilderApi): string {
  if (b.referenceIds.length === 0) return "None — place or lock an icon to compare against";
  if (b.reference.count === 0) return "The reference icon is not indexed yet — run Icons indexing";
  const locked = b.referenceIds.filter((id) => b.lockedIds.includes(id)).length;
  if (locked > 0) return `${locked} locked icon${locked === 1 ? "" : "s"}${b.reference.count < locked ? ` (${b.reference.count} indexed)` : ""}`;
  return `First placed icon: ${b.assets.find((a) => a.id === b.referenceIds[0])?.label ?? b.referenceIds[0]} (lock icons to choose)`;
}

function FilteredPane({ b }: { b: BuilderApi }) {
  if (b.libraryRepo !== null) return <p className="bld-hint" data-testid="builder-recipe-groups">Draws from the groups picked in GROUP below; empties fill from the full library</p>;
  return <>
    <CategoryChips b={b} testid="builder-recipe-category" />
    <p className="bld-hint">Empties — fill from full library</p>
  </>;
}

/** 📁 Folders: all + every category, shared by the Filtered recipe and the library filter: one drop-down list (2026-11-14; was a wall of chips, unusable with many folders). */
export function CategoryChips({ b, testid }: { b: BuilderApi; testid: string }) {
  const current = b.listView.category;
  return <label className="bld-category">
    <span className="bld-eyebrow">CATEGORY</span>
    <select className="svg-input bld-category-select" data-testid={testid} aria-label="Category" value={current}
      onChange={(e) => b.actions.setCategory(e.target.value)}>
      {b.categories.map((c) => <option key={c} value={c}>{c}</option>)}
    </select>
  </label>;
}
