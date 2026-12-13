// SvgRow.tsx — one approved source per row (prompt §2/§16): checkbox, the AI
// thumbnail beside the SVG the row SHOWS — the user's chosen version when there
// is one, else the newest valid (I-54) — file identity + relative path,
// generation status, review status, version/tokens/cost (the SVG's, then the
// main AI image's — "SVG gen." / "Image gen.", 2026-10-19), the file actions
// (location, copy, code, history) and the row's own Generate / Approve /
// Decline. Every reader asks `shownVersion`, so the badge, the preview, Copy
// and the buttons can never disagree. Every code action stays disabled until a
// valid SVG exists, and the active row is visually distinct from a merely
// checked one.

import { memo, useCallback, useMemo } from "react";
import { useRowBinding, type RegisterCheckedRow } from "../ui/checkedrows";
import { selectIntent, type SelectIntent } from "../lib/reviewselect";
import { isRowGestureClick } from "../ui/rowgesture";
import type { ReviewStatus } from "../lib/svgfile";
import { isReview, NO_COST, REVIEW_LABEL } from "../lib/svgmodel";
import { STYLE_ID_SEP } from "../lib/svgstyles";
import type { PreviewBackground } from "../lib/svgbackground";
import { costLabel, costNote, fmtTokens } from "../lib/svgusage";
import type { DirHandleLike } from "../lib/fs";
import { previewTargetOf, shownVersion, targetPathOf } from "./rowmodel";
import SvgThumbs from "./SvgThumbs";
import { PROBLEM_LABEL, type SvgSource } from "./sources";
import type { Placement, SvgOperation, SvgRow } from "./types";
import LazyPreview from "../ui/LazyPreview";

export interface SvgRowActions {
  activeId: string | null;
  checked: string[];
  thumb: number;
  bg: PreviewBackground;
  /** Bumped by every pick and scan so the SVG preview re-reads its file. */
  rootToken: number;
  rootRef: { current: DirHandleLike | null };
  toggleCheck: (id: string) => void;
  selectRow: (id: string, intent: SelectIntent) => void;
  generate: (ids: string[], placement?: Placement, operation?: SvgOperation) => void;
  decide: (ids: string[], decision: ReviewStatus) => void;
  /** Takes the row out of the list by declining its image in Selection V2. */
  remove: (ids: string[]) => void;
  copyCode: (id: string, version: number) => void;
  showCode: (id: string, version: number) => void;
  showHistory: (id: string) => void;
  openLocation: (id: string) => void;
  /** AI source regeneration + the main-version switch (2026-10-16). */
  requestImageRegen: (ids: string[]) => void;
  setImageVersion: (id: string, version: number | null) => void;
  /** Sources whose AI image is being regenerated (2026-10-19). */
  imgRunning: string[];
  /** Shows a recorded SVG version — the Versions dialog's owner (2026-10-19 chips). */
  preferVersion: (id: string, version: number) => Promise<string | null>;
}

export type SvgRowPresentation = Omit<SvgRowActions, "checked" | "activeId" | "imgRunning" | "thumb" | "bg">;

export interface SvgRowProps {
  row: SvgRow;
  thumb: number;
  bg: PreviewBackground;
  imgBusy: boolean;
  a: SvgRowPresentation;
  register: RegisterCheckedRow;
}

function SvgRowView({ row, thumb, bg, imgBusy, a, register }: SvgRowProps) {
  const ref = useRowBinding(row.source.id, register);
  const id = row.source.id;
  return (
    <div ref={ref} role="listitem" data-testid={`svg-row-${id}`} tabIndex={-1}
      className={`svg-row ${row.review}${row.corrupt ? " corrupt" : ""}`}
      onClick={(e) => { if (isRowGestureClick(e)) a.selectRow(id, selectIntent(e)); }}
      onKeyDown={(e) => { if (e.target === e.currentTarget && e.key === "Enter") { e.preventDefault(); a.selectRow(id, "replace"); } }}>
      <input type="checkbox" className="svg-check" data-testid={`svg-check-${id}`}
        aria-label={`Select ${row.source.name}`} onClick={(e) => e.stopPropagation()}
        onChange={() => a.toggleCheck(id)} />
      <RowPreview row={row} thumb={thumb} bg={bg} imgBusy={imgBusy} a={a} />
      <RowDetails row={row} imgBusy={imgBusy} a={a} />
    </div>
  );
}

export default memo(SvgRowView);

const RowPreview = memo(function RowPreview({ row, thumb, bg, imgBusy, a }: {
  row: SvgRow; thumb: number; bg: PreviewBackground; imgBusy: boolean; a: SvgRowPresentation;
}) {
  const aiActions = useMemo(() => ({ running: imgBusy, onMain: a.setImageVersion }), [imgBusy, a.setImageVersion]);
  const onPreferSvg = useCallback((sourceId: string, version: number) => { void a.preferVersion(sourceId, version); }, [a]);
  return (
    <LazyPreview size={thumb} width={row.baseAiPath ? thumb * 3 + 36 : thumb * 2 + 24}>
      <SvgThumbs rootRef={a.rootRef} rootToken={a.rootToken} row={row} thumb={thumb} bg={bg}
        aiActions={aiActions} onPreferSvg={onPreferSvg} />
    </LazyPreview>
  );
});

const RowDetails = memo(function RowDetails({ row, imgBusy, a }: { row: SvgRow; imgBusy: boolean; a: SvgRowPresentation }) {
  return <>
    <FileCell row={row} />
    <StatusCell row={row} />
    <ReviewCell row={row} />
    <UsageCell row={row} />
    <FileActions row={row} a={a} />
    <DecisionActions row={row} imgBusy={imgBusy} a={a} />
  </>;
});

/** Location / copy / code / history — all disabled until a version exists. */
function FileActions({ row, a }: { row: SvgRow; a: SvgRowPresentation }) {
  const id = row.source.id;
  // The version Copy hands out is the version the preview shows — one owner.
  const target = previewTargetOf(row);
  const version = target?.version ?? 0;
  const hasSvg = target !== null;
  const click = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); fn(); };
  return (
    <div className="svg-file-actions">
      <button type="button" className="svg-btn tiny" data-testid={`svg-location-${id}`}
        onClick={click(() => a.openLocation(id))}>Location</button>
      <button type="button" className="svg-btn tiny" data-testid={`svg-copy-${id}`} disabled={!hasSvg}
        onClick={click(() => a.copyCode(id, version))}>Copy</button>
      <button type="button" className="svg-btn tiny" data-testid={`svg-code-${id}`} disabled={!hasSvg}
        onClick={click(() => a.showCode(id, version))}>Code</button>
      <button type="button" className="svg-btn tiny" data-testid={`svg-history-${id}`} disabled={(row.meta?.versions.length ?? 0) === 0}
        onClick={click(() => a.showHistory(id))}>Versions</button>
      <button type="button" className="svg-btn tiny danger" data-testid={`svg-remove-${id}`} disabled={row.running || row.queued}
        title={row.running || row.queued ? "Generating or queued — wait, or drop it from the queue first"
          : "Remove from this list: marks the image declined in Selection V2 (Undo brings it back)"}
        onClick={click(() => a.remove([id]))}>Remove</button>
    </div>
  );
}

/** The row's own generate/regenerate and its approve/decline/needs-review/regenerate marks. */
function DecisionActions({ row, imgBusy, a }: { row: SvgRow; imgBusy: boolean; a: SvgRowPresentation }) {
  const id = row.source.id;
  const shown = shownVersion(row);
  const click = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); fn(); };
  return (
    <div className="svg-decision-actions">
      <button type="button" className="svg-btn tiny primary" data-testid={`svg-generate-${id}`}
        onClick={click(() => a.generate([id], "front", row.newest ? "regenerate" : "generate"))}>{row.newest ? "Regenerate" : "Generate"}</button>
      <button type="button" className="svg-btn tiny warning" data-testid={`svg-needs-review-${id}`} disabled={shown === null}
        title="Regenerated — new review" onClick={click(() => a.decide([id], "needs-review"))}>⚠</button>
      <button type="button" className="svg-btn tiny success" data-testid={`svg-approve-${id}`} disabled={shown === null}
        onClick={click(() => a.decide([id], "approved"))}>✓</button>
      <button type="button" className="svg-btn tiny danger" data-testid={`svg-decline-${id}`}
        title="Decline this item (even before an SVG is generated)" onClick={click(() => a.decide([id], "declined"))}>✕</button>
      <button type="button" className="svg-btn tiny" data-testid={`svg-review-reset-${id}`}
        title="Reset to no decision (Pending)" onClick={click(() => a.decide([id], "pending"))}>↺</button>
      <RegenStatusButtons id={id} disabled={shown === null} decide={a.decide} />
      <span className="svg-decision-sep" aria-hidden="true" />
      <ImageRegenButton id={id} running={imgBusy} onClick={click(() => a.requestImageRegen([id]))} />
    </div>
  );
}

/** The two "must be regenerated" marks (2026-11-06): overlapping shapes, wrong geometry. */
function RegenStatusButtons({ id, disabled, decide }: { id: string; disabled: boolean; decide: SvgRowPresentation["decide"] }) {
  const mark = (status: "regen-overlaps" | "regen-geometry") => (e: React.MouseEvent) => { e.stopPropagation(); decide([id], status); };
  return (
    <>
      <button type="button" className="svg-btn tiny regen-overlaps" data-testid={`svg-regen-overlaps-${id}`} disabled={disabled}
        title={`Mark: ${REVIEW_LABEL["regen-overlaps"]} (shapes overlap)`} onClick={mark("regen-overlaps")}>⧉</button>
      <button type="button" className="svg-btn tiny regen-geometry" data-testid={`svg-regen-geometry-${id}`} disabled={disabled}
        title={`Mark: ${REVIEW_LABEL["regen-geometry"]} (wrong shapes or proportions) — Ctrl+Shift+G on the active row`} onClick={mark("regen-geometry")}>△</button>
    </>
  );
}

/** The raster action under the vector ones; waits while this row's image is in flight (2026-10-19). */
function ImageRegenButton({ id, running, onClick }: { id: string; running: boolean; onClick: (e: React.MouseEvent) => void }) {
  return (
    <button type="button" className="svg-btn tiny primary svg-img-regen" data-testid={`svg-row-image-regen-${id}`} disabled={running}
      title={running ? "This AI source image is being regenerated" : "Regenerate this AI source image via the image connection"}
      onClick={onClick}>{running ? "◍ Regenerating…" : "◍ Regenerate image"}</button>
  );
}

function styleLabel(id: string): string {
  const at = id.indexOf(STYLE_ID_SEP);
  return at < 0 ? "Base · line stroke" : id.slice(at + STYLE_ID_SEP.length).replace(/_/g, " ");
}

function FileCell({ row }: { row: SvgRow }) {
  const target = targetPathOf(row); // the ONE file a row is about (I-56)
  return (
    <div className="svg-file-main">
      <div className="svg-row-style-label" data-testid={`svg-style-label-${row.source.id}`}>{styleLabel(row.source.id)}</div>
      <div className="svg-file-name" title={row.source.name}>{row.source.name}</div>
      <div className="svg-file-sub" data-testid={`svg-target-${row.source.id}`} title={target}>{target}</div>
      <ProblemLine row={row} />
      <div className={`svg-persist${row.corrupt ? " error" : ""}`} data-testid={`svg-persist-${row.source.id}`}
        title={pairFilePathOf(row.source)}>
        {row.corrupt ? "Pair file unreadable — SVGs on disk are kept" : row.meta ? "Pair file saved" : "Not generated yet"}
      </div>
    </div>
  );
}

/**
 * What the scan could not fully use, on the row itself (design D8): one status
 * line per reason, so a pair that needs attention is never just a count in a
 * banner and never silently absent from the list.
 */
function ProblemLine({ row }: { row: SvgRow }) {
  if (row.source.problems.length === 0) return null;
  return (
    <div className="svg-file-problem" data-testid={`svg-problem-${row.source.id}`}
      title={row.source.problems.map((p) => p.reason).join(" · ")}>
      {row.source.problems.map((p) => PROBLEM_LABEL[p.kind]).join(" · ")}
    </div>
  );
}

/** The pair file beside that SVG — the file the persist line reports. */
function pairFilePathOf(source: SvgSource): string {
  return source.metaPath;
}

/** "." for the root, so a row never shows a stray leading slash. */
/** The badge: "Next attempt" (grey) while the row waits in the queue, else its own status. */
function StatusCell({ row }: { row: SvgRow }) {
  const badge = row.queued && !row.running ? "queued" : row.status;
  return (
    <div className="svg-cell" data-testid={`svg-status-${row.source.id}`}>
      <span className={`svg-badge ${badge}`}>{badge === "queued" ? "Next attempt" : label(badge)}</span>
      {row.running && <span className="svg-progress-mini" aria-hidden="true"><span /></span>}
      {row.error !== null && <small className="svg-error" title={row.error}>{row.error}</small>}
    </div>
  );
}

/** The item's review status: ONE per row, so switching versions cannot change it. */
function ReviewCell({ row }: { row: SvgRow }) {
  return (
    <div className="svg-cell" data-testid={`svg-review-${row.source.id}`}>
      <span className={`svg-badge ${row.review}`}>{label(row.review)}</span>
    </div>
  );
}

/** Two halves: the shown SVG version's spend, then the main AI image's (2026-10-19). */
function UsageCell({ row }: { row: SvgRow }) {
  return (
    <div className="svg-cell svg-usage" data-testid={`svg-usage-${row.source.id}`}>
      <SvgSpend row={row} />
      <ImageSpend row={row} />
    </div>
  );
}

/** Version, tokens and cost of the shown SVG version — reported or Estimated. */
function SvgSpend({ row }: { row: SvgRow }) {
  const v = shownVersion(row);
  return (
    <div className="svg-usage-part" data-testid={`svg-usage-svg-${row.source.id}`}>
      <small className="svg-usage-head">SVG gen.</small>
      <strong>{v ? `v${v.version}` : "—"}</strong>
      <small>{v === null ? "no usage" : `${fmtTokens(v.usage.total)} tokens`}</small>
      <small title={v === null ? undefined : costNote(v.model, v.cost)}>{costLabel(v?.cost ?? NO_COST)}</small>
    </div>
  );
}

/** The same three lines for the AI image shown as main; absent until the pair has an image history. */
function ImageSpend({ row }: { row: SvgRow }) {
  const history = row.meta?.imageVersions ?? [];
  if (history.length === 0) return null;
  const main = history.find((v) => v.status === "done" && v.version === row.meta?.imagePreferred) ?? null;
  return (
    <div className="svg-usage-part image" data-testid={`svg-usage-img-${row.source.id}`}>
      <small className="svg-usage-head">Image gen.</small>
      <strong>{main ? `v${main.version}` : "original"}</strong>
      <small>{main === null ? "no usage" : `${fmtTokens(main.usage.total)} tokens`}</small>
      <small title={main === null ? undefined : costNote(main.model, main.cost)}>{costLabel(main?.cost ?? NO_COST)}</small>
    </div>
  );
}

function label(value: string): string {
  if (isReview(value) && value !== "pending") return REVIEW_LABEL[value];
  return value.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}
