// EditButton.tsx — ✎ Edit in the rows and the grids of SVG to upload and Upload (2026-12-28): a sheet opens in the SVG
// builder, an icon in Generate SVG; ← there brings the user back to the list (state/editvisit.ts).
import { startEdit, type EditTab } from "../state/editvisit";

const TITLES: Record<EditTab, string> = {
  generateSvg: "Open this icon in Generate SVG to change it; ← there brings you back to this list",
  svgBuilder: "Open this sheet in the SVG builder to change it; ← there brings you back to this list",
};

export default function EditButton({ testid, to, ids, name }: { testid: string; to: EditTab; ids: readonly string[]; name: string }) {
  return (
    <button type="button" className="svg-btn tiny" data-testid={testid} title={TITLES[to]}
      onClick={(e) => { e.stopPropagation(); startEdit({ to, ids, name }); }}>✎ Edit</button>
  );
}
