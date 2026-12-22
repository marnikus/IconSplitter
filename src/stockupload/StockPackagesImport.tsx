// StockPackagesImport.tsx — "🗄 Import packages to database" in the Upload tab
// (2026-12-18, docs/current/sor/library-db.md). On Folders, the packages the
// scan lists are copied into the library database: each one's export record,
// SVG and EPS — never its JPG, which is rendered again from the SVG when an
// upload needs it. A counted bar runs while it reads and sends (RULE 28) and
// the result stays beside the button (RULE 27).
import { useState } from "react";
import { beginFileLoad } from "../lib/fileload";
import { markRunning } from "../lib/runbusy";
import type { DirHandleLike } from "../lib/fs";
import type { ExportedItem } from "../lib/stockupload/types";
import { importPackages } from "../library/packagestore";
import { isPackageRoot } from "../library/packageroot";

const count = (n: number): string => `${n} package${n === 1 ? "" : "s"}`;

export default function StockPackagesImport({ root, items }: { root: DirHandleLike | null; items: readonly ExportedItem[] }) {
  const [note, setNote] = useState<{ text: string; err: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  if (root === null || isPackageRoot(root) || items.length === 0) return null; // nothing to copy, or already working from the database
  const run = async () => {
    setBusy(true);
    setNote(null);
    const load = beginFileLoad("stock", "Importing packages into the database", { total: items.length });
    markRunning("library-import", true); // no reload and no other database meanwhile (library/switchdb.ts)
    let done = 0;
    try {
      const out = await importPackages(root, items, (n) => { load.settle(n - done); done = n; });
      const skipped = out.skipped > 0 ? ` · ${out.skipped} without an SVG left out` : "";
      setNote(out.failed === null ? { text: `Database: ${count(out.saved)} saved (record, SVG, EPS — no images)${skipped}`, err: out.skipped > 0 }
        : { text: `Import stopped after ${count(out.saved)} — ${out.failed}`, err: true });
    } finally {
      load.end();
      markRunning("library-import", false);
      setBusy(false);
    }
  };
  return <>
    <button type="button" className="svg-btn" data-testid="stock-import-library" disabled={busy}
      title="Copy the listed packages into the database on this computer: each export record, SVG and EPS. JPGs are not stored — they are rendered again from the SVG for an upload. Use the 📁 Folders / 🗄 Database switch at the top to work from it."
      onClick={() => { void run(); }}>{busy ? "Importing…" : "🗄 Import packages to database"}</button>
    {note !== null && <span className={`library-mode-note${note.err ? " is-error" : ""}`} data-testid="stock-import-library-note" role="status">{note.text}</span>}
  </>;
}
