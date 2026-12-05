// SvgDownloadDialog.tsx — the Generate SVG "Download" popup (2026-12-05, user):
// tick what to save (SVG — the version each row shows; AI source image — its
// chosen image), pick the folder with 📁 (its full path is shown after the
// button) and Download. While it is open the tab's own keys stay quiet; Esc
// or a click outside closes it. Nothing is written until Download is pressed.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { fsSupported } from "../../batch/picker";
import type { DirHandleLike } from "../../lib/fs";
import { bindingRevision, boundRootPathInfo, subscribeRootBindings } from "../../lib/knownroots";
import { DOWNLOAD_KINDS, planDownload, type DownloadItem, type DownloadKind, type DownloadPlan } from "../../lib/svgdownload";
import { pickTargetFolder } from "../../ui/pickroot";
import { captureFromPaste } from "../../ui/rootcapture";
import { lastDownloadFolder, lastDownloadKinds, rememberDownloadFolder, rememberDownloadKinds, type DownloadFolder } from "./downloadrows";
import { insideOpened } from "./rundownload";

export interface SvgDownloadDialogProps {
  items: readonly DownloadItem[];
  /** The opened folder: a target inside it is warned about. */
  root: DirHandleLike | null;
  onClose: () => void;
  onStart: (kinds: readonly DownloadKind[], folder: DownloadFolder, where: string) => void;
}

const KIND_LABEL: Record<DownloadKind, string> = { svg: "SVG — the version each row shows", ai: "AI source image — the chosen image" };

/** Every key is the popup's while it is open (the list's E, A, D … would act behind it); Esc closes it. */
function useKeyGuard(onEsc: () => void): void {
  const esc = useRef(onEsc);
  esc.current = onEsc;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      if (e.key === "Escape") { e.preventDefault(); esc.current(); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
}

interface Target { folder: DownloadFolder | null; path: string; note: string | null; inside: boolean; pick: () => void }

/** Is the picked folder the opened one or inside it? */
function useInside(root: DirHandleLike | null, folder: DownloadFolder | null): boolean {
  const [inside, setInside] = useState(false);
  useEffect(() => {
    let live = true;
    if (folder !== null) void insideOpened(root, folder.handle).then((v) => { if (live) setInside(v); });
    return () => { live = false; };
  }, [root, folder]);
  return inside;
}

/** The user's Ctrl+V of the folder's path (copied in Explorer) binds it — only when it names THIS folder (I-52/I-63). */
function usePastedPath(folder: DownloadFolder | null): void {
  useEffect(() => {
    if (folder === null) return undefined;
    const onPaste = (e: Event) => { void captureFromPaste((e as ClipboardEvent).clipboardData?.getData("text/plain") ?? "", folder.handle); };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [folder]);
}

/** The picked folder and its full path — bound later by a paste or when the local helper finds it. */
function useTarget(root: DirHandleLike | null): Target {
  const [folder, setFolder] = useState<DownloadFolder | null>(lastDownloadFolder);
  const [note, setNote] = useState<string | null>(null);
  const inside = useInside(root, folder);
  usePastedPath(folder);
  useSyncExternalStore(subscribeRootBindings, bindingRevision);
  const pick = () => {
    if (!fsSupported()) { setNote("Saving to a folder needs Chrome or Edge"); return; }
    void pickTargetFolder().then((picked) => {
      if (picked === null) return;
      rememberDownloadFolder(picked);
      setFolder(picked);
      setNote(null);
    });
  };
  const path = folder === null ? "" : folder.path || boundRootPathInfo(folder.handle).path;
  return { folder, path, note, inside, pick };
}

export default function SvgDownloadDialog(p: SvgDownloadDialogProps) {
  const [kinds, setKinds] = useState<readonly DownloadKind[]>(lastDownloadKinds);
  const target = useTarget(p.root);
  useKeyGuard(p.onClose);
  const plan = planDownload(p.items, kinds, []);
  const toggle = (k: DownloadKind, on: boolean) => {
    rememberDownloadKinds(on ? [...kinds, k] : kinds.filter((x) => x !== k));
    setKinds(lastDownloadKinds());
  };
  const go = () => { if (target.folder !== null) p.onStart(kinds, target.folder, target.path || target.folder.handle.name); };
  return (
    <div className="svg-backdrop" role="dialog" aria-modal="true" aria-labelledby="svg-download-title"
      data-testid="svg-download-dialog" onClick={p.onClose}>
      <div className="svg-modal narrow" onClick={(e) => e.stopPropagation()}>
        <div className="svg-modal-head">
          <h2 id="svg-download-title">Download selected</h2>
          <button type="button" className="svg-btn ghost tiny" aria-label="Close" data-testid="svg-download-close" onClick={p.onClose}>✕</button>
        </div>
        <div className="svg-modal-body">
          <p>{p.items.length} selected {p.items.length === 1 ? "row" : "rows"} — tick what to save:</p>
          <Kinds items={p.items} kinds={kinds} onToggle={toggle} />
          <FolderPick target={target} />
          <p data-testid="svg-download-summary">{summaryText(kinds, plan)}</p>
          <Actions ready={target.folder !== null && plan.files.length > 0} onClose={p.onClose} onGo={go} />
        </div>
      </div>
    </div>
  );
}

function Actions({ ready, onClose, onGo }: { ready: boolean; onClose: () => void; onGo: () => void }) {
  return (
    <div className="svg-modal-actions">
      <button type="button" className="svg-btn" data-testid="svg-download-cancel" onClick={onClose}>Cancel</button>
      <button type="button" className="svg-btn primary" data-testid="svg-download-go" disabled={!ready} onClick={onGo}>⬇ Download</button>
    </div>
  );
}

function Kinds({ items, kinds, onToggle }: { items: readonly DownloadItem[]; kinds: readonly DownloadKind[]; onToggle: (k: DownloadKind, on: boolean) => void }) {
  return (
    <div className="svg-field-checks" role="group" aria-label="What to save">
      {DOWNLOAD_KINDS.map((k) => (
        <label key={k} className="svg-field-check">
          <input type="checkbox" data-testid={`svg-download-kind-${k}`} checked={kinds.includes(k)}
            onChange={(e) => onToggle(k, e.target.checked)} />
          <span>{KIND_LABEL[k]} ({planDownload(items, [k], []).files.length})</span>
        </label>
      ))}
    </div>
  );
}

function FolderPick({ target }: { target: Target }) {
  const shown = target.folder === null ? "No folder chosen"
    : target.path !== "" ? target.path : `“${target.folder.handle.name}” — full path not found yet: copy the folder's path in Explorer and press Ctrl+V here`;
  return (
    <div className="svg-download-folder" style={{ margin: "12px 0 4px" }}>
      <button type="button" className="svg-btn" data-testid="svg-download-folder" onClick={target.pick}
        title="Choose the folder to save the files in">📁 Folder…</button>
      {" "}<span data-testid="svg-download-path" title={shown} style={{ wordBreak: "break-all" }}>{shown}</span>
      {target.note !== null && <p className="svg-warning" role="alert" data-testid="svg-download-folder-note">{target.note}</p>}
      {target.inside && <p className="svg-warning" data-testid="svg-download-inside">
        This folder is inside the opened folder: the next scan or Register will find the copies.</p>}
    </div>
  );
}

function summaryText(kinds: readonly DownloadKind[], plan: DownloadPlan): string {
  if (kinds.length === 0) return "Tick SVG or AI source image.";
  if (plan.files.length === 0) return "Nothing to save: no selected row has an SVG yet.";
  const files = `${plan.files.length} ${plan.files.length === 1 ? "file" : "files"} will be saved`;
  const none = plan.noSvg === 0 ? "" : ` · ${plan.noSvg} ${plan.noSvg === 1 ? "row has" : "rows have"} no SVG yet`;
  return `${files}${none}. A name already in the folder is kept; the copy gets a number.`;
}
