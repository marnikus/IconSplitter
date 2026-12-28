// FolderOnlyTab.tsx — a tab that makes new icons out of pictures has nothing to show on 🗄 Database (2026-12-28,
// docs/current/sor/database-without-folders.md): pictures lie in folders, the database keeps none. It says so and offers
// the one step that helps; nothing of the folder is read before it.
import { setLibraryMode } from "../state/librarymode";

export default function FolderOnlyTab({ name, testid }: { name: string; testid: string }) {
  return (
    <section className="svg-panel svg-center" data-testid={testid}>
      <p><strong>{name}</strong> works with pictures in a folder. The library database keeps finished icons, no pictures.</p>
      <button type="button" className="svg-btn primary" data-testid={`${testid}-switch`} onClick={() => setLibraryMode("folder")}>📁 Switch to Folders</button>
    </section>
  );
}
