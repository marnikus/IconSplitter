// EditLayersPanel.tsx — the Layers panel of edit mode (2026-11-29): a column
// on the right of the artboard, against the window's edge, listing every object with a small preview,
// inside the file's groups and the edit groups, topmost first. A click on a
// row selects it (Ctrl / Shift adds or removes); a click on a group or layer
// row selects everything in it; what is selected on the artboard is marked
// here. The tree and the selection rule live in lib/pathedit/layertree.

import { memo, useMemo, useRef } from "react";
import type { EditorState } from "../../lib/pathedit/gesture";
import { isLocked } from "../../lib/pathedit/isolate";
import { layerRows, layerTree, objectThumb, ownersUnder, selectOwners, type LayerNode, type Thumb } from "../../lib/pathedit/layertree";
import type { PathModel, SubPath } from "../../lib/pathedit/model";
import { sameSubRefs, subsByOwner } from "../../lib/pathedit/objects";
import { recordPick } from "../../lib/pathedit/session";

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

interface RowProps { id: string; node: LayerNode; depth: number; selected: boolean; /** Isolate mode: nothing in this row can be picked. */ locked: boolean; thumb: Thumb | null; onPick: (additive: boolean) => void }

function Row({ id, node, depth, selected, locked, thumb, onPick }: RowProps) {
  const group = node.kind === "object" ? node.group : null;
  return (
    <button type="button" role="option" aria-selected={selected} data-testid={id} className={`svg-edit-layer ${node.kind}${selected ? " selected" : ""}${locked ? " locked" : ""}`}
      style={{ paddingLeft: 6 + depth * 14 }} title={node.label} onClick={(e) => onPick(e.ctrlKey || e.metaKey || e.shiftKey)}>
      {node.kind === "object" ? <ThumbView thumb={thumb} /> : <span className="svg-edit-layer-glyph" aria-hidden="true">{GLYPH[node.kind]}</span>}
      <span className="svg-edit-layer-name">{node.label}</span>
      {group !== null && <span className="svg-edit-layer-badge" title={`In edit group ${group}`}>G{group}</span>}
    </button>
  );
}

export default function EditLayersPanel({ testid, source, st, setSt }: PanelProps) {
  const model = st?.session.model ?? null;
  const rows = useMemo(() => (model === null ? [] : layerRows(layerTree(source, model))), [source, model]);
  const picked = new Set(st?.session.objects ?? []);
  const thumbOf = useThumbs(source, model, st?.drag === null);
  const free = (node: LayerNode): number[] => ownersUnder(node).filter((o) => st !== null && !isLocked(st.session, o));
  const pick = (node: LayerNode, additive: boolean) => {
    const owners = free(node); // isolate mode: a locked object is not picked from the list either
    if (st !== null && owners.length > 0) setSt({ ...st, session: recordPick(st.session, selectOwners(st.session, owners, additive)) });
  };
  return (
    <aside className="svg-edit-layers" data-testid={`${testid}-layers`} aria-label="Layers">
      <div className="svg-edit-layers-head">Layers</div>
      <div className="svg-edit-layers-list" role="listbox" aria-multiselectable="true">
        {rows.map(({ node, depth }) => (
          <Row key={node.key} id={`${testid}-layer-${node.key}`} node={node} depth={depth} onPick={(additive) => pick(node, additive)}
            selected={ownersUnder(node).every((o) => picked.has(o))} locked={free(node).length === 0}
            thumb={node.kind === "object" ? thumbOf(node.owner) : null} />
        ))}
        {rows.length === 0 && <p className="svg-edit-layers-empty">No objects</p>}
      </div>
    </aside>
  );
}
