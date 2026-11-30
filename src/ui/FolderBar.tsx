// FolderBar.tsx — the one folder control every tab shares (I-44) and the
// read-only row under it (I-46): a green "Open folder" button whose label never
// changes, then the picked folder's complete path as plain text. Why the row and
// not a field: the File System Access API hands a page only the picked folder's
// NAME, so the real path is captured at pick time from the user's own Explorer
// copy (ui/pickroot, I-35) — there is nothing here to type, clear or paste.
// The path is bound to the root's HANDLE (I-63): a capture made for one folder
// never appears for a same-named folder (the report of 2026-10-09), and a
// capture made by any picker appears in every row at once, with no reload
// (I-36/RULE 24).

import { useEffect, useSyncExternalStore } from "react";
import type { DirHandleLike } from "../lib/fs";
import { bindingRevision, boundRootPathInfo, subscribeRootBindings } from "../lib/knownroots";
import type { RootPathInfo } from "../lib/rootpath";
import { bindPasteCapture } from "./rootcapture";
import { foldersOf, isCombinedRoot, membersOf, withFolderChecked, withoutFolder } from "../lib/combinedroot";
import { addNextPickTo, queueRootForNextPick } from "./pickroot";

/** The full path of `root`, re-read whenever any tab captures one. */
function useRootPath(root: DirHandleLike | null): RootPathInfo {
  useSyncExternalStore(subscribeRootBindings, bindingRevision, bindingRevision);
  return boundRootPathInfo(root);
}

/** The one button that opens the folder picker — the same words in every tab. */
/** `root` (2026-11-30): with a folder open, ＋ Add folder joins another one to it — both are scanned as one list. */
export function OpenFolderButton({ onClick, testid, root }: { onClick: () => void; testid: string; root?: DirHandleLike | null }) {
  return (
    <>
      <button
        type="button" className="folder-open" data-testid={testid} onClick={onClick}
        title="Pick the folder to scan — the path Explorer copied is captured with it (replaces the folders open now)"
      >
        Open folder
      </button>
      {root != null && root.name !== "" && (
        <button
          type="button" className="svg-btn folder-add" data-testid={`${testid}-add`}
          title="Add another folder: its content is combined with the folder open now into one list (Open folder starts over with one)"
          onClick={() => { addNextPickTo(root); onClick(); }}
        >
          ＋ Add folder
        </button>
      )}
      {root != null && foldersOf(root).length > 1 && <FoldersMenu root={root} testid={testid} open={onClick} />}
    </>
  );
}

/**
 * FOLDERS ▾ (2026-12-01): the combined folders as a list with checkboxes — uncheck one to leave it out of the scan
 * (it stays in the list), ✕ to take it out. Each change re-opens the tab's folder through its own open step.
 */
function FoldersMenu({ root, testid, open }: { root: DirHandleLike; testid: string; open: () => void }) {
  useSyncExternalStore(subscribeRootBindings, bindingRevision, bindingRevision);
  const list = foldersOf(root);
  const checked = list.filter((f) => f.on).length;
  const apply = (next: DirHandleLike) => { if (next !== root) { queueRootForNextPick(next); open(); } };
  return (
    <details className="folder-menu" data-testid={`${testid}-folders`}>
      <summary className="svg-btn" title="The folders read as one list — uncheck one to leave it out, ✕ takes it off the list">Folders {checked}/{list.length} ▾</summary>
      <div className="folder-menu-list" role="group" aria-label="Combined folders">
        {list.map((f, k) => (
          <div className="folder-menu-row" key={k} data-testid={`${testid}-folder-${k}`}>
            <label title={boundRootPathInfo(f.handle).path || f.handle.name}>
              <input type="checkbox" data-testid={`${testid}-folder-check-${k}`} checked={f.on} disabled={f.on && checked === 1}
                onChange={(e) => apply(withFolderChecked(root, k, e.target.checked))} />
              <code>{boundRootPathInfo(f.handle).path || f.handle.name}</code>
            </label>
            <button type="button" className="svg-btn tiny" data-testid={`${testid}-folder-remove-${k}`} title="Take this folder off the list (nothing on disk changes)"
              aria-label={`Remove ${f.handle.name} from the list`} onClick={() => apply(withoutFolder(root, k))}>✕</button>
          </div>
        ))}
      </div>
    </details>
  );
}

/**
 * The picked folder's complete path, on its own full-width line below the
 * controls: read-only text — never an input, never a button — plus the one
 * honest note when the browser withheld the path (I-46).
 */
export function FolderPathRow({ root, testid }: { root: DirHandleLike | null; testid: string }) {
  const info = useRootPath(root);
  useEffect(() => bindPasteCapture(root), [root]); // the user's own Ctrl+V still captures (I-52)
  if (root === null || root.name === "") return null;
  if (isCombinedRoot(root)) return <CombinedPathRow root={root} testid={testid} />;
  const path = info.path === "" ? root.name : info.path;
  const warning = note(info);
  return (
    <div
      className={`folder-path${warning === "" ? "" : " warn"}`} data-testid={testid}
      title={warning === "" ? path : `${path} — ${warning}`}
    >
      <span className="folder-path-label">Full path</span>
      <code>{path}</code>
      <em>{warning}</em>
    </div>
  );
}

/** A combined root (lib/combinedroot.ts): every member folder's path (its name while the path is unknown). */
function CombinedPathRow({ root, testid }: { root: DirHandleLike; testid: string }) {
  const paths = membersOf(root).map((m) => boundRootPathInfo(m).path || m.name);
  return (
    <div className="folder-path" data-testid={testid} title={paths.join(" + ")}>
      <span className="folder-path-label">{paths.length} folders combined</span>
      <code>{paths.join("  +  ")}</code>
      <em />
    </div>
  );
}

/**
 * The row's note: which state this path is in, and — when there is none — the
 * one action that still fills it in (I-46/I-52). The whole sentence is in the
 * row's `title`, so a long path never hides the way out.
 */
function note(info: RootPathInfo): string {
  if (info.path !== "") return "";
  // both ways out are named, because the row cannot know which one the browser
  // will allow: Rescan re-reads the clipboard, Ctrl+V needs no permission (I-52)
  return "full path not found yet — start the local helper (it finds it), then Rescan";
}
