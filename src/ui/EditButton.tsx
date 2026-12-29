// EditButton.tsx — ✎ Edit in the rows and the grids of SVG to upload and Upload (2026-12-28), and in their warning about
// finished files (2026-12-29), where the name is a link to the same place: a sheet opens in the SVG builder, an icon in
// Generate SVG; ← there brings the user back to the list (state/editvisit.ts).
import { startEdit, type EditTab } from "../state/editvisit";

const TITLES: Record<EditTab, string> = {
  generateSvg: "Open this icon in Generate SVG to change it; ← there brings you back to this list",
  svgBuilder: "Open this sheet in the SVG builder to change it; ← there brings you back to this list",
};

/** `link`: the name itself, as a link. */
export default function EditButton({ testid, to, ids, name, link = false }: { testid: string; to: EditTab; ids: readonly string[]; name: string; link?: boolean }) {
  return (
    <button type="button" className={link ? "edit-link" : "svg-btn tiny"} data-testid={testid} title={TITLES[to]}
      onClick={(e) => { e.stopPropagation(); startEdit({ to, ids, name }); }}>{link ? name : "✎ Edit"}</button>
  );
}
