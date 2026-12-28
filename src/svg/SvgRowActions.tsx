// SvgRowActions.tsx — the tools of ONE approved source: its files (location, copy, code, versions, remove) and its
// generate / decision marks. A row of the list shows them in its own cells; the small preview (svg/sheet, 2026-12-24)
// shows the very same components beside the icon under the pointer, so the two can never offer different things.
// `ids` starts their test ids: "svg" in the list, "svg-sheet" in the small preview.

import type { ReactNode } from "react";
import { REVIEW_LABEL } from "../lib/svgmodel";
import { previewTargetOf, shownVersion } from "./rowmodel";
import type { SvgRowPresentation } from "./SvgRow";
import type { SvgRow } from "./types";

export type ActionIds = "svg" | "svg-sheet";

function removeTitle(row: SvgRow): string {
  if (row.running || row.queued) return "Generating or queued — wait, or drop it from the queue first";
  return row.source.database === true ? "Remove from this list and from the database (Undo brings it back)"
    : "Remove from this list: marks the image declined in Selection V2 (Undo brings it back)";
}

/** Location / copy / code / history — all disabled until a version exists. */
export function FileActions({ row, a, ids = "svg", children }: { row: SvgRow; a: SvgRowPresentation; ids?: ActionIds; children?: ReactNode }) {
  const id = row.source.id;
  // The version Copy hands out is the version the preview shows — one owner.
  const target = previewTargetOf(row);
  const version = target?.version ?? 0;
  const hasSvg = target !== null, database = row.source.database === true;
  const click = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); fn(); };
  return (
    <div className="svg-file-actions">
      {children}
      {!database && <button type="button" className="svg-btn tiny" data-testid={`${ids}-location-${id}`}
        onClick={click(() => a.openLocation(id))}>Location</button>}
      <button type="button" className="svg-btn tiny" data-testid={`${ids}-copy-${id}`} disabled={!hasSvg}
        onClick={click(() => a.copyCode(id, version))}>Copy</button>
      <button type="button" className="svg-btn tiny" data-testid={`${ids}-code-${id}`} disabled={!hasSvg}
        onClick={click(() => a.showCode(id, version))}>Code</button>
      <button type="button" className="svg-btn tiny" data-testid={`${ids}-history-${id}`} disabled={(row.meta?.versions.length ?? 0) === 0}
        onClick={click(() => a.showHistory(id))}>Versions</button>
      <button type="button" className="svg-btn tiny danger" data-testid={`${ids}-remove-${id}`} disabled={row.running || row.queued}
        title={removeTitle(row)}
        onClick={click(() => a.remove([id]))}>Remove</button>
    </div>
  );
}

interface DecisionProps { row: SvgRow; imgBusy: boolean; a: SvgRowPresentation; ids?: ActionIds }

/** On 🗄 Database an icon is in it (✓) or not (✕); everything else needs the folder it was made in. */
export function DecisionActions(p: DecisionProps) {
  return p.row.source.database === true ? <DatabaseDecisions {...p} /> : <FolderDecisions {...p} />;
}

function DatabaseDecisions({ row, a, ids = "svg" }: DecisionProps) {
  const id = row.source.id, inside = row.review === "approved";
  const decide = (decision: "approved" | "declined") => (e: React.MouseEvent) => { e.stopPropagation(); a.decide([id], decision); };
  return (
    <div className="svg-decision-actions">
      <button type="button" className="svg-btn tiny success" data-testid={`${ids}-approve-${id}`} disabled={inside}
        title={inside ? "It is in the database" : "Bring it back into the database"} onClick={decide("approved")}>✓</button>
      <button type="button" className="svg-btn tiny danger" data-testid={`${ids}-decline-${id}`} disabled={!inside}
        title="Decline: take this icon out of the database (✓ or Undo brings it back)" onClick={decide("declined")}>✕</button>
    </div>
  );
}

/** The row's own generate/regenerate and its approve/decline/needs-review/regenerate marks. */
function FolderDecisions({ row, imgBusy, a, ids = "svg" }: DecisionProps) {
  const id = row.source.id;
  const shown = shownVersion(row);
  const click = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); fn(); };
  return (
    <div className="svg-decision-actions">
      <button type="button" className="svg-btn tiny primary" data-testid={`${ids}-generate-${id}`}
        onClick={click(() => a.generate([id], "front", row.newest ? "regenerate" : "generate"))}>{row.newest ? "Regenerate" : "Generate"}</button>
      <button type="button" className="svg-btn tiny warning" data-testid={`${ids}-needs-review-${id}`} disabled={shown === null}
        title="Regenerated — new review" onClick={click(() => a.decide([id], "needs-review"))}>⚠</button>
      <button type="button" className="svg-btn tiny ai-polished" data-testid={`${ids}-ai-polished-${id}`} disabled={shown === null}
        title={`Mark: ${REVIEW_LABEL["ai-polished"]} — an AI cleaned this SVG up, look at it again`} onClick={click(() => a.decide([id], "ai-polished"))}>✨</button>
      <button type="button" className="svg-btn tiny success" data-testid={`${ids}-approve-${id}`} disabled={shown === null}
        onClick={click(() => a.decide([id], "approved"))}>✓</button>
      <button type="button" className="svg-btn tiny danger" data-testid={`${ids}-decline-${id}`}
        title="Decline this item (even before an SVG is generated)" onClick={click(() => a.decide([id], "declined"))}>✕</button>
      <button type="button" className="svg-btn tiny" data-testid={`${ids}-review-reset-${id}`}
        title="Reset to no decision (Pending)" onClick={click(() => a.decide([id], "pending"))}>↺</button>
      <RegenStatusButtons id={id} ids={ids} disabled={shown === null} decide={a.decide} />
      <span className="svg-decision-sep" aria-hidden="true" />
      <ImageRegenButton id={id} ids={ids} running={imgBusy} onClick={click(() => a.requestImageRegen([id]))} />
    </div>
  );
}

/** The two "must be regenerated" marks (2026-11-06): overlapping shapes, wrong geometry. */
function RegenStatusButtons({ id, ids, disabled, decide }: { id: string; ids: ActionIds; disabled: boolean; decide: SvgRowPresentation["decide"] }) {
  const mark = (status: "regen-overlaps" | "regen-geometry") => (e: React.MouseEvent) => { e.stopPropagation(); decide([id], status); };
  return (
    <>
      <button type="button" className="svg-btn tiny regen-overlaps" data-testid={`${ids}-regen-overlaps-${id}`} disabled={disabled}
        title={`Mark: ${REVIEW_LABEL["regen-overlaps"]} (shapes overlap)`} onClick={mark("regen-overlaps")}>⧉</button>
      <button type="button" className="svg-btn tiny regen-geometry" data-testid={`${ids}-regen-geometry-${id}`} disabled={disabled}
        title={`Mark: ${REVIEW_LABEL["regen-geometry"]} (wrong shapes or proportions) — Ctrl+Shift+G on the active row`} onClick={mark("regen-geometry")}>△</button>
    </>
  );
}

/** The raster action under the vector ones; waits while this row's image is in flight (2026-10-19). */
function ImageRegenButton({ id, ids, running, onClick }: { id: string; ids: ActionIds; running: boolean; onClick: (e: React.MouseEvent) => void }) {
  return (
    <button type="button" className="svg-btn tiny primary svg-img-regen" data-testid={`${ids}-row-image-regen-${id}`} disabled={running}
      title={running ? "This AI source image is being regenerated" : "Regenerate this AI source image via the image connection"}
      onClick={onClick}>{running ? "◍ Regenerating…" : "◍ Regenerate image"}</button>
  );
}
