// DatabaseRowNote.tsx — the note under the review badge on 🗄 Database (2026-12-28): the row IS the database's icon, so there
// is nothing to compare (on 📁 Folders: DbNoteLine). A declined one is out of the database and can be brought back.
import type { SvgRow } from "./types";

export default function DatabaseRowNote({ row }: { row: SvgRow }) {
  const out = row.review !== "approved", testid = `svg-db-${row.source.id}`;
  return out
    ? <small className="svg-db-note out" data-testid={testid} title="✕ took this icon out of the database. ✓ brings it back as it was. After the next ↻ it is not listed any more.">Taken out of DB</small>
    : <small className="svg-db-note in" data-testid={testid} title="This icon comes from the database. A change made here is saved there at once.">✓ In DB</small>;
}
