// TransformButton.tsx — the edit toolbar's transform mode button (2026-12-04,
// user): the same as Ctrl+T or E — the selected objects in a box with a
// movable anchor point (lib/pathedit/transform). Pressed while the mode is on.

import type { EditorState } from "../../lib/pathedit/gesture";
import { toggleTransform } from "../../lib/pathedit/transform";

export default function TransformButton({ testid, st, setSt }: { testid: string; st: EditorState | null; setSt: (st: EditorState) => void }) {
  const on = st?.session.transform !== undefined;
  const none = st === null || (st.session.objects.length === 0 && st.session.selection.length === 0);
  return (
    <button type="button" className={`svg-btn tiny${on ? " primary" : ""}`} data-testid={`${testid}-transform`} aria-pressed={on} disabled={none && !on}
      title="Transform (Ctrl+T or E): drag the ⊕ anchor point anywhere; rotation turns around it, Shift + a handle scales evenly around it · Esc, Enter or again to end"
      onClick={() => { if (st !== null) setSt({ ...st, session: toggleTransform(st.session) }); }}>⤧</button>
  );
}
