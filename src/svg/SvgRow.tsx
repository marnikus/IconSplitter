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
import { useRowShown } from "../ui/rowwindow";
import { selectIntent, type SelectIntent } from "../lib/reviewselect";
import { isRowGestureClick } from "../ui/rowgesture";
import type { ReviewStatus } from "../lib/svgmodel";
import { NO_COST } from "../lib/svgmodel";
import type { PreviewBackground } from "../lib/svgbackground";
import { costLabel, costNote, fmtTokens } from "../lib/svgusage";
import type { DirHandleLike } from "../lib/fs";
import { groupName } from "../lib/library/groups";
import { useGroups } from "../library/groupstore";
import { shownVersion, targetPathOf } from "./rowmodel";
import { DecisionActions, FileActions } from "./SvgRowActions";
import { statusLabel, styleLabel } from "./rowlabels";
import SvgThumbs from "./SvgThumbs";
import { showsAiSource } from "./aivariants";
import DatabaseRowNote from "./DatabaseRowNote";
import DbNoteLine from "./DbNoteLine";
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
  const ref = useRowBinding(row.source.id, register), shown = useRowShown(ref, thumb);
  const id = row.source.id;
  return (
    <div ref={ref} role="listitem" data-testid={`svg-row-${id}`} tabIndex={-1}
      className={`svg-row ${row.review}${row.corrupt ? " corrupt" : ""}`}
      onClick={(e) => { if (isRowGestureClick(e)) a.selectRow(id, selectIntent(e)); }}
      onKeyDown={(e) => { if (e.target === e.currentTarget && e.key === "Enter") { e.preventDefault(); a.selectRow(id, "replace"); } }}>
      <input type="checkbox" className="svg-check" data-testid={`svg-check-${id}`}
        aria-label={`Select ${row.source.name}`} onClick={(e) => e.stopPropagation()}
        onChange={() => a.toggleCheck(id)} />
      {shown && <RowPreview row={row} thumb={thumb} bg={bg} imgBusy={imgBusy} a={a} />}
      {shown && <RowDetails row={row} imgBusy={imgBusy} a={a} />}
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
    <LazyPreview size={thumb} width={!showsAiSource(row) ? thumb : row.baseAiPath ? thumb * 3 + 36 : thumb * 2 + 24}>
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

function FileCell({ row }: { row: SvgRow }) {
  const target = targetPathOf(row); // the ONE file a row is about (I-56)
  return (
    <div className="svg-file-main">
      <div className="svg-row-style-label" data-testid={`svg-style-label-${row.source.id}`}>{styleLabel(row.source.id)}</div>
      <div className="svg-file-name" title={row.source.name}>{row.source.name}</div>
      {row.source.database !== true && <div className="svg-file-sub" data-testid={`svg-target-${row.source.id}`} title={target}>{target}</div>}
      <ProblemLine row={row} />
      <PersistLine row={row} />
    </div>
  );
}

/** On 🗄 Database the group the icon belongs to (no folder is said there, 2026-12-30). */
function GroupLine({ source }: { source: SvgRow["source"] }) {
  const groups = useGroups();
  return <div className="svg-persist" data-testid={`svg-persist-${source.id}`} title="Its group — kept in the database">{groupName(source.groupId, groups, source.group)}</div>;
}

/** Where the row's record is kept: its pair file, or on 🗄 Database its group. */
function PersistLine({ row }: { row: SvgRow }) {
  const { source } = row, testid = `svg-persist-${source.id}`;
  if (source.database === true) return <GroupLine source={source} />;
  return (
    <div className={`svg-persist${row.corrupt ? " error" : ""}`} data-testid={testid} title={pairFilePathOf(source)}>
      {row.corrupt ? "Pair file unreadable — SVGs on disk are kept" : row.meta ? "Pair file saved" : "Not generated yet"}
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
      <span className={`svg-badge ${badge}`}>{badge === "queued" ? "Next attempt" : statusLabel(badge)}</span>
      {row.running && <span className="svg-progress-mini" aria-hidden="true"><span /></span>}
      {row.error !== null && <small className="svg-error" title={row.error}>{row.error}</small>}
    </div>
  );
}

/** The item's review status: ONE per row, so switching versions cannot change it. */
function ReviewCell({ row }: { row: SvgRow }) {
  return (
    <div className="svg-cell" data-testid={`svg-review-${row.source.id}`}>
      <span className={`svg-badge ${row.review}`}>{statusLabel(row.review)}</span>
      {row.source.database === true ? <DatabaseRowNote row={row} /> : <DbNoteLine row={row} />}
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
