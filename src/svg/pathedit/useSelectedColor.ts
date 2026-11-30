// useSelectedColor.ts — the colour bar follows the selection (2026-11-30, user:
// "if the user selects a new object the colour should change to this object
// automatically"). Whenever the selected objects change, the one picked last
// lends its colour (fill, or a line-only shape's line colour) to the current
// colour. Nothing selected, or a colour that is not plain: the colour stays. A
// colour chosen by hand stays while the same objects stay selected.

import { useEffect, useRef } from "react";
import type { EditorState } from "../../lib/pathedit/gesture";
import { withFg } from "../../lib/pathedit/palette";
import { objectColor } from "../../lib/pathedit/recolour";
import { changePalette } from "./editcolors";

export function useSelectedColor(source: string, st: EditorState | null): void {
  const latest = useRef(st);
  latest.current = st;
  const key = st === null ? "" : st.session.objects.join(",");
  useEffect(() => {
    const s = latest.current?.session;
    const last = s?.objects[s.objects.length - 1];
    if (s === undefined || last === undefined) return;
    const color = objectColor(source, s.model, last);
    if (color !== null) changePalette((p) => withFg(p, color));
  }, [key, source]);
}
