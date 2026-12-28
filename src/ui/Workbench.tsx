// Workbench.tsx — top-level shell: mode switch, undo/redo bar, session autosave, activity log
// Shell is ONE viewport column: nav, scrolling tab area (app-main), log dock last (not overlay).

import { useEffect, useRef, useState } from "react";
import App from "../App";
import LogDock from "../log/LogDock";
import { log } from "../log/logstore";
import BatchPanel from "../batch/BatchPanel";
import SelectionV2Panel from "../selectionv2/SelectionV2Panel";
import SvgPanel from "../svg/SvgPanel";
import { autoUploadIsOn } from "../stockupload/autostore";
import StockUploadPanel from "../stockupload/StockUploadPanel";
import UploadPanel from "../upload/UploadPanel";
import SvgBuilderPanel from "../svgBuilder/SvgBuilderPanel";
import { useFilesFollow } from "../library/filefollower";
import SheetNotice from "../library/SheetNotice";
import { setAppState, type AppState } from "../state/appstore";
import { useEditVisit } from "../state/editvisit";
import { HistoryProvider } from "../state/HistoryProvider";
import { useLibraryMode } from "../state/librarymode";
import { useAppSlice } from "../state/useAppState";
import { usePrefsAutosave } from "../state/usePrefsAutosave";
import { useSessionAutosave } from "../state/useSessionAutosave";
import HistoryBar from "./HistoryBar";
import RebuildToast, { useRebuildWatch } from "./rebuildwatch";
import { armCompletionSound } from "./completionSound";
import ScrollTopButton from "./ScrollTopButton";
import ActivityBars from "./ActivityBars";
import EditReturn from "./EditReturn";
import FolderOnlyTab from "./FolderOnlyTab";
import LibraryModeSwitch from "./LibraryModeSwitch";
import StorageStatus from "./StorageStatus";
import LazyPreviewsToggle from "./LazyPreviewsToggle";
import PerfButton from "../perf/PerfButton";
import { useScrollMemory } from "./scrollmemory";

const TABS: { id: AppState["tab"]; label: string; testid: string }[] = [
  { id: "sheets", label: "Single sheets", testid: "tab-sheets" },
  { id: "batch", label: "Batch folders", testid: "tab-batch" },
  { id: "selectionV2", label: "Selection V2", testid: "tab-selection-v2" },
  { id: "generateSvg", label: "Generate SVG", testid: "tab-generate-svg" },
  { id: "upload", label: "SVG to upload", testid: "tab-upload" },
  { id: "svgBuilder", label: "SVG builder", testid: "tab-svg-builder" },
  { id: "stockUpload", label: "Upload", testid: "tab-stock-upload" },
];

const labelOf = (tab: AppState["tab"]): string => TABS.find((t) => t.id === tab)?.label ?? "";

export default function Workbench() {
  return (
    <HistoryProvider>
      <Shell />
    </HistoryProvider>
  );
}

function Shell() {
  const tab = useAppSlice("tab");
  const mainRef = useRef<HTMLElement | null>(null);
  const rebuild = useRebuildWatch();
  useSessionAutosave();
  usePrefsAutosave();
  useFilesFollow(); // on every tab: finished files follow their icons (2026-12-27)
  // each tab keeps its scroll position across a reload and a tab switch (2026-11-06)
  // … but an item opened with ✎ Edit starts at the top, and leaves that tab's place alone (2026-12-28)
  useScrollMemory(mainRef, useEditVisit() === null ? tab : null);
  return (
    <div className="app-shell bg-slate-950 text-slate-100" data-testid="app-shell" onPointerDownCapture={armCompletionSound} onKeyDownCapture={armCompletionSound}>
      <TopBars />
      <Nav tab={tab} />
      <EditReturn labelOf={labelOf} />
      <main ref={mainRef} className="app-main" data-testid="app-main">
        <Panels tab={tab} />
      </main>
      <LogDock />
      {/* The rebuilt page says so for a few seconds, then the line goes away. */}
      <RebuildToast notice={rebuild.notice} onDismiss={rebuild.dismiss} onAction={rebuild.reloadNow} />
      <SheetNotice />
      {/* Fixed float — kept after the layout rows so main and the dock stay adjacent (I-27). */}
      <ScrollTopButton target={mainRef} />
    </div>
  );
}

/** Always in view, above the tab buttons: ⏱ Auto upload while it is on, then the bars of what runs. */
function TopBars() {
  return (
    <div className="progress-mounts flex flex-col gap-1">
      <div id="stock-auto-mount" data-testid="stock-auto-mount"></div>
      <ActivityBars />
      <div id="svg-progress-mount" data-testid="svg-progress-mount"></div>
      <div id="batch-progress-mount" data-testid="batch-progress-mount"></div>
      <div id="upload-progress-mount" data-testid="upload-progress-mount"></div>
      <div id="stock-upload-progress-mount" data-testid="stock-upload-progress-mount"></div>
      <div id="builder-progress-mount" data-testid="builder-progress-mount"></div>
    </div>
  );
}

function Nav({ tab }: { tab: AppState["tab"] }) {
  return (
    <nav className="border-b border-white/10 bg-slate-900/60 px-4 py-2">
      <div className="flex w-full flex-wrap items-center gap-3">
        <TabBar tab={tab} />
        <div className="ml-auto flex items-center gap-3">
          <StorageStatus />
          <LibraryModeSwitch />
          <PerfButton />
          <LazyPreviewsToggle />
          <HistoryBar />
        </div>
      </div>
    </nav>
  );
}

function TabBar({ tab }: { tab: AppState["tab"] }) {
  return (
    <div className="flex gap-2" data-testid="tabbar">
      {TABS.map((t) => (
        <TabBtn key={t.id} active={tab === t.id} onClick={() => openTab(t.id)} testid={t.testid} label={t.label} />
      ))}
    </div>
  );
}

function Panels({ tab }: { tab: AppState["tab"] }) {
  return (
    <>
      {tab === "sheets" && <App />}
      <PictureTabs tab={tab} />
      <div className="svg-shell px-4 py-3" data-testid="svg-shell" hidden={tab !== "generateSvg"}>
        <SvgWorkspace active={tab === "generateSvg"} />
      </div>
      <UploadWorkspace active={tab === "upload"} />
      <SvgBuilderWorkspace active={tab === "svgBuilder"} />
      <StockUploadWorkspace active={tab === "stockUpload"} />
    </>
  );
}

const FOLDER_ONLY: Partial<Record<AppState["tab"], { name: string; testid: string }>> = {
  batch: { name: "Batch folders", testid: "batch-folder-only" }, selectionV2: { name: "Selection V2", testid: "v2-folder-only" },
};

/**
 * Batch folders and Selection V2 work with pictures in a folder: on 🗄 Database (2026-12-28) they are not there, so nothing
 * reads the remembered folder. A Batch opened on 📁 Folders before stays mounted behind the note: its run goes on.
 */
function PictureTabs({ tab }: { tab: AppState["tab"] }) {
  const folders = useLibraryMode() === "folder", batch = tab === "batch";
  const note = folders ? undefined : FOLDER_ONLY[tab];
  const [opened, setOpened] = useState(folders);
  useEffect(() => { if (folders) setOpened(true); }, [folders]);
  return (
    <>
      {(folders || opened) && <div className="batch-shell-outer w-full" data-testid="batch-shell-outer" hidden={!batch || !folders}>
        <TabWrapper>
          <BatchPanel active={batch && folders} />
        </TabWrapper>
      </div>}
      {tab === "selectionV2" && folders && <div className="v2-shell w-full px-4 py-3"><SelectionV2Panel /></div>}
      {note !== undefined && <TabWrapper><FolderOnlyTab {...note} /></TabWrapper>}
    </>
  );
}

/**
 * Lazy on first visit (2026-12-16): mounted from the start, Generate SVG scanned its folder on every reload —
 * beside the scan of the tab the user was really on. Once visited it stays mounted: a run must not stop.
 */
function SvgWorkspace({ active }: { active: boolean }) {
  const [visited, setVisited] = useState(active);
  useEffect(() => { if (active) setVisited(true); }, [active]);
  if (!active && !visited) return null;
  return <SvgPanel active={active} />;
}

/** Lazy on first visit; after that a hidden panel must not lose an in-flight run. */
function UploadWorkspace({ active }: { active: boolean }) {
  const [visited, setVisited] = useState(active);
  useEffect(() => { if (active) setVisited(true); }, [active]);
  if (!active && !visited) return null;
  return <div className="up-shell px-4 py-3" data-testid="upload-shell" hidden={!active}><UploadPanel active={active} /></div>;
}

/** Lazy on first visit; a hidden builder keeps its composition and scan state. */
function SvgBuilderWorkspace({ active }: { active: boolean }) {
  const [visited, setVisited] = useState(active);
  useEffect(() => { if (active) setVisited(true); }, [active]);
  if (!active && !visited) return null;
  return <div className="builder-shell px-4 py-3" data-testid="builder-shell" hidden={!active}><SvgBuilderPanel active={active} /></div>;
}

/** Lazy too — but from the start while ⏱ Auto upload is on: it must go on after a reload on any tab. */
function StockUploadWorkspace({ active }: { active: boolean }) {
  const [visited, setVisited] = useState(() => active || autoUploadIsOn());
  useEffect(() => { if (active) setVisited(true); }, [active]);
  if (!active && !visited) return null;
  return <div className="up-shell px-4 py-3" data-testid="stock-upload-shell" hidden={!active}><StockUploadPanel active={active} /></div>;
}

function TabWrapper({ children }: { children: React.ReactNode }) {
  return <div className="w-full px-4 py-6">{children}</div>;
}

function openTab(tab: AppState["tab"]): void {
  log({ feature: "app", action: "open-tab", detail: `tab=${tab}`, data: { tab } });
  setAppState({ tab });
}

function TabBtn({ active, onClick, label, testid }: { active: boolean; onClick: () => void; label: string; testid: string }) {
  return (
    <button
      data-testid={testid}
      onClick={onClick}
      className={`rounded-lg px-4 py-1.5 text-sm font-medium transition ${active ? "bg-indigo-500 text-white" : "text-slate-400 hover:bg-white/10 hover:text-slate-200"}`}
    >
      {label}
    </button>
  );
}
