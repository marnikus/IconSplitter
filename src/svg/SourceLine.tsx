// SourceLine.tsx — the Generate SVG tab's source bar: the folder button (always
// offered, so the tab can be pointed at a folder by hand instead of only
// inheriting the Selection root), the rescan, the honest counts of what the scan
// found — and, in its own read-only row below, the picked folder's full path
// (I-44/I-46). Extracted from SvgControls so both stay inside the RULE 18 budget.

import { auditText } from "./sourcelist";
import type { DirHandleLike } from "../lib/fs";
import { FolderPathRow, OpenFolderButton } from "../ui/FolderBar";
import DatabaseRow from "../ui/DatabaseRow";
import { FROM_DATABASE, READ_AGAIN } from "../ui/databasewords";
import RescanButton from "../ui/RescanButton";
import { useMemo } from "react";
import ImportFilesBar from "./ImportFilesBar";
import type { Discovery } from "./sources";

export interface SvgCounts {
  eligible: number;
  generated: number;
  approved: number;
  failed: number;
}

export interface SourceLineProps {
  rootName: string;
  root: DirHandleLike | null;
  /** 🗄 Database: no folder is chosen or shown. */
  database: boolean;
  discovery: Discovery | null;
  busy: string | null;
  counts: SvgCounts;
  onChooseRoot: () => void;
  onRescan: () => void;
}

/** The folder's path — or, on 🗄 Database, the database's. */
function Where({ root, database, discovery }: Pick<SourceLineProps, "root" | "database" | "discovery">) {
  if (!database) return <FolderPathRow root={root} testid="svg-folder-path" />;
  return discovery === null ? null : <DatabaseRow turn={discovery} items={discovery.sources.length} testid="svg-database-row" />;
}

export default function SourceLine({ rootName, root, database, discovery, busy, counts, onChooseRoot, onRescan }: SourceLineProps) {
  const ids = useMemo(() => (database ? discovery?.sources.map((s) => s.id) ?? [] : []), [database, discovery]);
  return (
    <>
      <div className="svg-toolbar">
        <div className="svg-source">
          {!database && <OpenFolderButton testid="svg-open-folder" onClick={onChooseRoot} root={root} />}
          {rootName !== "" && <RescanButton root={root} busy={busy} signal={discovery} onClick={onRescan} testid="svg-rescan" label={database ? READ_AGAIN : "↻ Rescan approved"} />}
          {database && <ImportFilesBar ids={ids} onDone={onRescan} />}
          <span className="svg-recursive" data-testid="svg-scope-copy">
            {database ? FROM_DATABASE : `Approved Selection images only · recursive · ${discovery?.sources.length ?? 0} sources`}
          </span>
          {/* The whole picture, so a short list is never a mystery (invariant I-33). */}
          {discovery !== null && !database && <span className="svg-audit" data-testid="svg-audit">{auditText(discovery.audit)}</span>}
        </div>
        <div className="svg-summary">
          <Chip value={counts.eligible} label="eligible" testid="svg-count-eligible" />
          <Chip value={counts.generated} label="generated" testid="svg-count-generated" />
          <Chip value={counts.approved} label="approved" cls="approved" testid="svg-count-approved" />
          <Chip value={counts.failed} label="failed" cls="failed" testid="svg-count-failed" />
        </div>
      </div>
      <Where root={root} database={database} discovery={discovery} />
    </>
  );
}

function Chip({ value, label, cls, testid }: { value: number; label: string; cls?: string; testid: string }) {
  return <span className={`svg-chip${cls ? ` ${cls}` : ""}`} data-testid={testid}><strong>{value}</strong>{label}</span>;
}
