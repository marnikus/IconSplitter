// useEditorTailCut.ts — the tail cutter inside the edit mode (2026-11-09), on
// the ONE open artwork as it is right now (unsaved edits included). Highlight
// (Ctrl+J / "Cut tails") finds the tails with the Cutter algo settings and draws
// their boxes on the artboard — pressed again while they show, it turns that
// preview off (2026-11-30); Apply (Ctrl+L) cuts exactly those tails into the
// session as ONE history step. Highlights belong to the model snapshot they were
// found on, invalidating in O(1) without re-serializing SVG on pointermove.
// With the Cutter algo setting "preview by itself" the highlight runs as soon
// as an image opens in edit mode, and waits for the user's Apply (or Ctrl+J).

import { useEffect, useRef, useState, type RefObject } from "react";
import type { EditorState } from "../../lib/pathedit/gesture";
import type { PathModel } from "../../lib/pathedit/model";
import { commit } from "../../lib/pathedit/session";
import { cutTails, findTails, type Tail } from "../../lib/tailcut";
import { getCutSettings, useCutSettings } from "../tailcut/cutsettings";
import { setTailMarksHidden, useTailMarksHidden } from "../tailcut/tailreview";
import { useTailMarks } from "../tailcut/tailmarks";

export interface EditorTailCutArgs {
  host: RefObject<HTMLDivElement | null>;
  getCurrent: () => string;
  /** The session's object each shape of that text is: layers that moved and objects the session made change the numbers (2027-01-01). */
  owners: () => number[];
  model: PathModel | null;
  /** The model the open session started from (null before it starts): a new one is a newly opened image. */
  opened: PathModel | null;
  html: string;
  view: string;
  applyCut: (markup: string) => void;
}

export interface EditorTailCut {
  run: () => void;
  highlight: () => void;
  apply: () => void;
  pending: number;
  note: string;
}

interface Review { source: string; model: PathModel | null; tails: Tail[]; owners: number[] }

export function cutIntoSession(st: EditorState, cut: PathModel): EditorState {
  const drawn = st.session.model.subs.filter((s) => s.owner === undefined);
  const next = commit(st.session, { subs: [...cut.subs, ...drawn] });
  return { ...st, session: { ...next, selection: [], active: null }, drag: null, snap: null, marquee: null };
}

const plural = (n: number) => `${n} tail${n === 1 ? "" : "s"}`;

function whyNot(review: Review | null, model: PathModel | null): string {
  if (review === null) return "Nothing highlighted — press Ctrl+J first";
  return review.model === model ? "No tails to cut" : "The artwork changed — press Ctrl+J again";
}

interface CutState { review: Review | null; fresh: Review | null; shown: boolean; setReview: (r: Review | null) => void; setNote: (s: string) => void }

/** Ctrl+J: shows the preview; while it shows, turns it off (nothing was cut). */
function toggled(state: CutState, preview: () => void): () => void {
  return () => {
    if (!state.shown) { preview(); return; }
    state.setReview(null);
    state.setNote("Preview off — nothing was cut · Ctrl+J shows it again");
  };
}

function buildCutOps(a: EditorTailCutArgs, state: CutState) {
  const preview = () => {
    const current = a.getCurrent();
    const tails = findTails(current, getCutSettings().tolerancePx);
    state.setReview({ source: current, model: a.model, tails, owners: a.owners() });
    setTailMarksHidden(false);
    state.setNote(tails.length === 0 ? "No tails found" : `${plural(tails.length)} highlighted — Ctrl+L cuts · Ctrl+J turns the preview off`);
  };
  const highlight = toggled(state, preview);
  const cut = (source: string, tails: Tail[]) => {
    const after = cutTails(source, tails);
    if (after === null) { state.setNote("Nothing to cut"); return; }
    a.applyCut(after);
    state.setNote(`Cut ${plural(tails.length)} — Ctrl+Z undoes · Finish edit saves`);
  };
  const apply = () => (state.fresh === null ? state.setNote(whyNot(state.review, a.model)) : cut(state.fresh.source, state.fresh.tails));
  const run = () => {
    if (!getCutSettings().auto) { highlight(); return; }
    const current = a.getCurrent();
    cut(current, findTails(current, getCutSettings().tolerancePx));
  };
  return { run, highlight, apply, preview };
}

/** The Cutter algo setting "preview by itself": every image opened in edit mode is previewed at once. */
function usePreviewOnOpen(opened: PathModel | null, preview: () => void): void {
  const latest = useRef(preview);
  latest.current = preview;
  useEffect(() => {
    if (opened !== null && getCutSettings().editPreview) latest.current();
  }, [opened]);
}

export function useEditorTailCut(a: EditorTailCutArgs): EditorTailCut {
  const look = useCutSettings();
  const hidden = useTailMarksHidden();
  const [review, setReview] = useState<Review | null>(null);
  const [note, setNote] = useState("");
  const fresh = review !== null && review.model === a.model && review.tails.length > 0 ? review : null;
  const shown = fresh === null || hidden ? undefined : {
    tails: fresh.tails.map((t) => ({ tip: t.tip, path: t.path, shape: fresh.owners[t.shape] ?? t.shape })),
    color: look.color,
    paddingPx: look.paddingPx,
  };
  useTailMarks(a.host, `${a.view}|${a.html}`, shown);
  const { preview, ...ops } = buildCutOps(a, { review, fresh, shown: shown !== undefined, setReview, setNote });
  usePreviewOnOpen(a.opened, preview);
  return { ...ops, pending: fresh === null ? 0 : fresh.tails.length, note };
}
