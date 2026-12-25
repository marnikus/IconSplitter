// SaveToDbButton.tsx — 🗄 Save to DB beside the export of SVG to upload and the SVG builder (2026-12-25): the picked
// items' finished files go to the library database, without an export.
export default function SaveToDbButton(p: { className: string; testid: string; count: number; what: string; disabled?: boolean; onSave: () => void }) {
  return (
    <button type="button" className={p.className} data-testid={p.testid} disabled={p.count === 0 || p.disabled === true} onClick={p.onSave}
      title={p.count === 0 ? `Select ${p.what}s first`
        : `Saves the SVG + EPS of ${p.count === 1 ? `this ${p.what}` : `these ${p.count} ${p.what}s`} to the library database without exporting: nothing is written to your folder and no AI request is made. No JPG or PNG is stored — it is drawn from the database when it is needed.`}>
      🗄 Save to DB ({p.count})</button>
  );
}
