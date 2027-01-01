// EditLayersPanel.tsx — the Layers panel of edit mode (2026-11-29): a column
// on the right of the artboard, against the window's edge, listing every object with a small preview,
// inside the file's groups and the edit groups, topmost first. A click on a
// row selects it (Ctrl / Shift adds or removes); a click on a group or layer
// row selects everything in it; what is selected on the artboard is marked
// here. Rows are dragged to another place, in another group too (2027-01-01,
// useLayerDrag.ts); Delete, or 🗑 in the panel's head, deletes the marked ones
// (lib/pathedit/remove). The tree and the selection rule live in lib/pathedit/layertree.

import { memo, useMemo, useRef } from "react";
import type { EditorState } from "../../lib/pathedit/gesture";
import { INDENT } from "../../lib/pathedit/layerdrop";
import { isLocked } from "../../lib/pathedit/isolate";
import { layerRows, layerTree, objectThumb, ownersUnder, selectOwners, type LayerNode, type LayerRow, type Thumb } from "../../lib/pathedit/layertree";
import type { PathModel, SubPath } from "../../lib/pathedit/model";
import { sameSubRefs, subsByOwner } from "../../lib/pathedit/objects";
import { removeObjects } from "../../lib/pathedit/remove";
import { recordPick } from "../../lib/pathedit/session";
import { useLayerDrag, type LayerDrag } from "./useLayerDrag";

interface PanelProps {
  testid: string;
  source: string;
  st: EditorState | null;
  setSt: (st: EditorState) => void;
}

const GLYPH = { layer: "▾", group: "▣" } as const;

/** The object's small picture; redrawn only when its outline or paint changed. */
const ThumbView = memo(function ThumbView({ thumb }: { thumb: Thumb | null }) {
  if (thumb === null) return <span className="svg-edit-layer-thumb" />;
  return (
    <svg className="svg-edit-layer-thumb" viewBox={thumb.viewBox} aria-hidden="true">
      <path d={thumb.d} fill={thumb.fill} stroke={thumb.stroke} strokeWidth={thumb.strokeWidth} vectorEffect="non-scaling-stroke" />
    </svg>
  );
});

interface Kept { subs: readonly SubPath[] | undefined; paint: string; thumb: Thumb | null }

/**
 * Each object's preview, made again only when its own lines or paint changed —
 * and not while a drag is under way (`still` false): the artboard alone follows
 * the pointer, the picture catches up on release.
 */
function useThumbs(source: string, model: PathModel | null, still: boolean): (owner: number) => Thumb | null {
  const kept = useRef({ source, byOwner: new Map<number, Kept>() });
  if (kept.current.source !== source) kept.current = { source, byOwner: new Map() };
  return (owner) => {
    if (model === null) return null;
    const subs = subsByOwner(model).get(owner);
    const paint = `${model.paint?.[owner] ?? ""}|${model.nostroke?.includes(owner) ?? false}`;
    const hit = kept.current.byOwner.get(owner);
    if (hit !== undefined && (!still || (hit.paint === paint && sameSubRefs(hit.subs, subs)))) return hit.thumb;
    const thumb = objectThumb(source, model, owner);
    kept.current.byOwner.set(owner, { subs, paint, thumb });
    return thumb;
  };
}

interface RowProps {
  id: string; node: LayerNode; depth: number; selected: boolean; thumb: Thumb | null;
  /** Isolate mode: nothing in this row can be picked. */
  locked: boolean;
  /** While rows are dragged: this one is, or they would go inside it. */
  mark: string;
  onPick: (additive: boolean) => void;
  onPress?: React.PointerEventHandler<HTMLElement>;
}

function Row({ id, node, depth, selected, locked, mark, thumb, onPick, onPress }: RowProps) {
  const group = node.kind === "object" ? node.group : null;
  return (
    <button type="button" role="option" aria-selected={selected} data-testid={id} data-layer="" className={`svg-edit-layer ${node.kind}${selected ? " selected" : ""}${locked ? " locked" : ""}${mark}`}
      style={{ paddingLeft: INDENT.first + depth * INDENT.step }} title={`${node.label} — drag it to another place or group`} onPointerDown={onPress} onClick={(e) => onPick(e.ctrlKey || e.metaKey || e.shiftKey)}>
      {node.kind === "object" ? <ThumbView thumb={thumb} /> : <span className="svg-edit-layer-glyph" aria-hidden="true">{GLYPH[node.kind]}</span>}
      <span className="svg-edit-layer-name">{node.label}</span>
      {group !== null && <span className="svg-edit-layer-badge" title={`In edit group ${group}`}>G{group}</span>}
    </button>
  );
}

const markOf = (drag: LayerDrag | null, key: string): string =>
  (drag === null ? "" : `${drag.rows.includes(key) ? " dragged" : ""}${drag.to?.at === "inside" && drag.to.key === key ? " drop-inside" : ""}`);

/** The line where the dragged rows land, in the list's own units; null when they cannot go there. */
function lineAt(drag: LayerDrag, list: HTMLElement | null): { top: number; left: number } | null {
  const row = drag.to === null ? undefined : list?.querySelectorAll<HTMLElement>("[data-layer]")[drag.to.row];
  if (drag.to === null || list === null || row === undefined) return null;
  const at = row.getBoundingClientRect();
  return { top: (drag.to.under ? at.bottom : at.top) - list.getBoundingClientRect().top + list.scrollTop, left: INDENT.first + drag.to.depth * INDENT.step };
}

/** What is dragged, at the pointer, and the line where it lands. */
function DragView({ testid, drag, name, list }: { testid: string; drag: LayerDrag; name: string; list: HTMLElement | null }) {
  const line = lineAt(drag, list);
  return (
    <>
      {line !== null && <div className="svg-edit-layers-line" data-testid={`${testid}-layers-line`} style={line} />}
      <div className={`svg-edit-layers-drag${drag.to === null ? " nowhere" : ""}`} data-testid={`${testid}-layers-drag`} style={{ left: drag.x + 12, top: drag.y + 8 }}>
        {drag.rows.length === 1 ? name : `${drag.rows.length} layers`}
      </div>
    </>
  );
}

/** The panel's head: its name, and 🗑 for every marked row — whole, also when only some of its points are picked. */
function Head({ testid, st, setSt }: Pick<PanelProps, "testid" | "st" | "setSt">) {
  const some = st !== null && st.session.objects.some((o) => subsByOwner(st.session.model).has(o) && !isLocked(st.session, o));
  return (
    <div className="svg-edit-layers-head">
      <span>Layers</span>
      <button type="button" className="svg-btn tiny" data-testid={`${testid}-layers-delete`} disabled={!some}
        title="Delete the selected layers (Delete) — Ctrl+Z brings them back" aria-label="Delete the selected layers"
        onClick={() => { if (st !== null) setSt({ ...st, session: removeObjects(st.session) }); }}>🗑</button>
    </div>
  );
}

const nameOf = (rows: readonly LayerRow[], key: string): string => rows.find((r) => r.node.key === key)?.node.label ?? "";

/** The list's rows: the tree, every node on its own row. */
function useRows(source: string, model: PathModel | null) {
  const rows = useMemo(() => (model === null ? [] : layerRows(layerTree(source, model))), [source, model]);
  const places = useMemo(() => rows.map(({ node, depth }) => ({ key: node.key, depth })), [rows]);
  return { rows, places };
}

export default function EditLayersPanel({ testid, source, st, setSt }: PanelProps) {
  const model = st?.session.model ?? null;
  const { rows, places } = useRows(source, model);
  const list = useRef<HTMLDivElement | null>(null);
  const { drag, press, wasDrag } = useLayerDrag({ source, st, setSt, list, rows: places });
  const picked = new Set(st?.session.objects ?? []);
  const thumbOf = useThumbs(source, model, st?.drag === null);
  const free = (node: LayerNode): number[] => ownersUnder(node).filter((o) => st !== null && !isLocked(st.session, o));
  const pick = (node: LayerNode, additive: boolean) => {
    const owners = free(node); // isolate mode: a locked object is not picked from the list either
    if (st !== null && owners.length > 0 && !wasDrag()) setSt({ ...st, session: recordPick(st.session, selectOwners(st.session, owners, additive)) });
  };
  return (
    <aside className="svg-edit-layers" data-testid={`${testid}-layers`} aria-label="Layers">
      <Head testid={testid} st={st} setSt={setSt} />
      <div ref={list} className={`svg-edit-layers-list${drag === null ? "" : " dragging"}`} role="listbox" aria-multiselectable="true">
        {rows.map(({ node, depth }) => (
          <Row key={node.key} id={`${testid}-layer-${node.key}`} node={node} depth={depth} onPick={(additive) => pick(node, additive)}
            selected={ownersUnder(node).every((o) => picked.has(o))} locked={free(node).length === 0} mark={markOf(drag, node.key)}
            onPress={free(node).length === ownersUnder(node).length ? press(node.key) : undefined} thumb={node.kind === "object" ? thumbOf(node.owner) : null} />
        ))}
        {rows.length === 0 && <p className="svg-edit-layers-empty">No objects</p>}
        {drag !== null && <DragView testid={testid} drag={drag} list={list.current} name={nameOf(rows, drag.rows[0])} />}
      </div>
    </aside>
  );
}
