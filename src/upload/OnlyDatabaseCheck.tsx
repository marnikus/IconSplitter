// OnlyDatabaseCheck.tsx — ☑ Only from the database, beside the folder buttons of SVG to upload (2026-12-26, onlydatabase.ts).
import { useLibraryMode } from "../state/librarymode";
import { setOnlyDatabase, useOnlyDatabaseTick } from "./onlydatabase";

const TITLE = "List and process only the icons the database has. The folder is not read, and finished files are saved to the database, not into the folder.";

export default function OnlyDatabaseCheck({ busy }: { busy: boolean }) {
  const on = useOnlyDatabaseTick();
  if (useLibraryMode() !== "database") return null;
  return (
    <label className="up-only-db" title={TITLE}>
      <input type="checkbox" data-testid="upload-only-db" checked={on} disabled={busy} onChange={(e) => setOnlyDatabase(e.target.checked)} />
      🗄 Only from the database
    </label>
  );
}
