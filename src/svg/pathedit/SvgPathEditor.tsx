// SvgPathEditor.tsx — the full-screen edit surface on one icon (2026-11-06):
// every control sits OUTSIDE the artboard — the top bar (tools, thin / preset
// stroke switch, which row this is, Finish edit, Cancel), the ‹ › arrows on the
// artboard's sides (previous / next SVG), and the hotkey legend at the bottom.
// The logic lives in useEditMode; nothing is written here: Finish and "save &
// go" hand the rewritten file text to the caller — and so does "Save changes
// after edit" (the checkbox after Layers, 2026-11-30) after every change.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { EditorState } from "../../lib/pathedit/gesture";
import { setTool, type Tool } from "../../lib/pathedit/session";
import { annotatePaths } from "../../lib/pathedit/svgdoc";
import { buildSvgPreview } from "../../lib/svgpreview";
import { EDIT_HOTKEYS } from "./hotkeys";
import ZoomReset from "../../ui/ZoomReset";
import PreviewBgPicker from "../../ui/PreviewBgPicker";
import { previewFrame } from "../../lib/svgbackground";
import { CONTROL_COLOR_DEFAULT, setEditSettings, useEditSettings } from "../editsettings";
import { CutterSettingsButton, HideMarksButton } from "../tailcut/TailCutBar";
import { useEditMode, type EditMode, type EditNav } from "./useEditMode";
import EditColorBar from "./EditColorBar";
import EditLayersPanel from "./EditLayersPanel";
import type { EditorTailCut } from "./useEditorTailCut";
import TransformButton from "./TransformButton";

export type { EditNav } from "./useEditMode";

export interface SvgPathEditorProps {
  /** The icon file's text as it is on disk. */
  source: string;
  /** The artboard's box; fitted to the window when absent. */
  box?: { width: number; height: number };
  testid: string;
  label: string;
  /** The rewritten file text — only the changed shapes differ. */
  onFinish: (markup: string) => void;
  onCancel: () => void;
  /** "Save changes after edit": writes the artwork as it is now; absent = the checkbox is not offered. */
  onAutoSave?: (markup: string) => Promise<boolean>;
  nav?: EditNav;
  /** Shown to the left of the artboard, outside it (the AI source panel). */
  aside?: ReactNode;
}

/** Room the top bar, the legend and the side arrows take around the artboard. */
const CHROME = { w: 160, h: 260 };
/** The side panel's width (CSS .svg-edit-aside) plus its gap. */
const ASIDE_W = 380;
/** The room the Layers panel takes on the right (CSS .svg-edit-stage:has(> .svg-edit-layers) padding). */
const LAYERS_W = 234;

/** The edit surface's class: marked while isolate mode is on (a light red background). */
const surfaceClass = (st: EditorState | null): string => `svg-edit-surface${st?.session.locked === undefined ? "" : " isolating"}`;

/** The room the panels beside the artboard take: the AI source and the Layers panel, when shown. */
const besideWidth = (aside: boolean, layers: boolean): number => (aside ? ASIDE_W : 0) + (layers ? LAYERS_W : 0);

/** The largest box of the icon's ratio that fits the window beside the chrome. */
function useFittedBox(ratio: number, given?: { width: number; height: number }, beside = 0): { width: number; height: number } {
  const [win, setWin] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const on = () => setWin({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  if (given !== undefined) return given;
  const h = Math.max(200, Math.min(win.h - CHROME.h, (win.w - CHROME.w - beside) / ratio));
  return { width: Math.round(h * ratio), height: Math.round(h) };
}

export default function SvgPathEditor(p: SvgPathEditorProps) {
  const art = useMemo(() => buildSvgPreview(annotatePaths(p.source)), [p.source]);
  const host = useRef<HTMLDivElement | null>(null);
  const board = useRef<HTMLDivElement | null>(null);
  const margin = useRef<HTMLDivElement | null>(null);
  const layers = useEditSettings().layers;
  const box = useFittedBox(art.ok ? art.ratio : 1, p.box, besideWidth(p.aside !== undefined, layers));
  const mode = useEditMode({ host, board, margin, source: p.source, html: art.html, onFinish: p.onFinish, onClose: p.onCancel, onAutoSave: p.onAutoSave, nav: p.nav });
  return (
    <div className={surfaceClass(mode.st)} data-testid={`${p.testid}-editor`} onClick={(e) => e.stopPropagation()}>
      <TopBar testid={p.testid} mode={mode} position={p.nav?.position ?? p.label} onCancel={p.onCancel} />
      <div className="svg-edit-stage">
        {p.aside !== undefined && <div className="svg-edit-aside">{p.aside}</div>}
        <SideArrow testid={`${p.testid}-prev`} glyph="‹" title="Previous SVG (←)" disabled={!(p.nav?.canPrev ?? false)} onClick={() => mode.go(-1, "ask")} />
        <Board host={host} board={board} margin={margin} box={box} testid={p.testid} label={p.label} mode={mode} />
        <SideArrow testid={`${p.testid}-next`} glyph="›" title="Next SVG (→)" disabled={!(p.nav?.canNext ?? false)} onClick={() => mode.go(1, "ask")} />
        <LayersColumn testid={p.testid} source={p.source} mode={mode} />
      </div>
      <Legend testid={p.testid} />
      {mode.leave !== null && <LeaveDialog testid={p.testid} closing={mode.leave === "close"} onAnswer={mode.resolveLeave} />}
    </div>
  );
}

/** The artboard: the icon in its shadow root, and the hint while no shape is picked. */
interface BoardProps {
  host: React.RefObject<HTMLDivElement | null>;
  board: React.RefObject<HTMLDivElement | null>;
  margin: React.RefObject<HTMLDivElement | null>;
  box: { width: number; height: number };
  testid: string;
  label: string;
  mode: EditMode;
}

function Board({ host, board, margin, box, testid, label, mode }: BoardProps) {
  const picking = mode.st !== null && mode.st.session.objects.length === 0;
  const { bg, controlColor } = useEditSettings();
  const frame = previewFrame(bg);
  return (
    <div ref={board} className={`svg-edit-board${frame.outline ? " contrast" : ""}`} style={{ width: box.width, height: box.height, background: frame.color }}>
      <div ref={margin} className="svg-edit-pasteboard" data-testid={`${testid}-pasteboard`} aria-hidden="true" />
      <div ref={host} className="svg-preview editing" style={{ width: box.width, height: box.height, transform: mode.zoom.transform, transformOrigin: "0 0", ["--ov-z" as string]: mode.zoom.view.scale, ["--ov-c" as string]: controlColor }}
        role="img" aria-label={`${label} — editing`} data-testid={testid} data-stroke={mode.view} data-tool={mode.st?.session.tool ?? "select"} />
      <ZoomReset testid={testid} zoom={mode.zoom} />
      {picking && <p className="svg-edit-hint" data-testid={`${testid}-pick`}>Click a shape to edit · Shift+click adds · drag a box over anchors</p>}
    </div>
  );
}

function SideArrow({ testid, glyph, title, disabled, onClick }: { testid: string; glyph: string; title: string; disabled: boolean; onClick: () => void }) {
  return <button type="button" className="svg-edit-arrow" data-testid={testid} title={title} aria-label={title} disabled={disabled} onClick={onClick}>{glyph}</button>;
}

function TopBar({ testid, mode, position, onCancel }: { testid: string; mode: EditMode; position: string; onCancel: () => void }) {
  const st = mode.st;
  return (
    <div className="svg-edit-toolbar" data-testid={`${testid}-toolbar`}>
      <ToolButtons testid={testid} st={st} onTool={(t) => st && mode.setSt({ ...st, session: setTool(st.session, t) })} />
      <TransformButton testid={testid} st={st} onToggle={mode.shapes.transform} />
      <EditColorBar testid={testid} selected={st?.session.objects.length ?? 0} onFillSelected={mode.fillSelected} onColor={mode.paintSelected} />
      <ShapeTools testid={testid} none={(st?.session.objects.length ?? 0) === 0} mode={mode} />
      <ObjectTools testid={testid} st={st} shapes={mode.shapes} />
      <IsolateButton testid={testid} st={st} onToggle={mode.isolate} />
      <button type="button" role="switch" aria-checked={mode.view === "thin"} className={`svg-btn tiny${mode.view === "thin" ? " primary" : ""}`}
        data-testid={`${testid}-stroke`} title="Thin lines / the preset stroke (Shift+I)" onClick={mode.toggleView}>
        {mode.view === "thin" ? "◫ Thin lines" : "◼ Preset stroke"}
      </button>
      <BoardBg />
      <ControlColor testid={testid} />
      <span className="svg-edit-position" data-testid={`${testid}-position`}>{position}</span>
      <CutTools testid={testid} cut={mode.cut} />
      <LayersToggle testid={testid} />
      <AutosaveToggle testid={testid} autosave={mode.autosave} />
      <span className="svg-edit-spacer" />
      <button type="button" className="svg-btn tiny primary" data-testid={`${testid}-finish`} disabled={!mode.dirty}
        title="Write the edited shapes into the SVG and leave (Enter) — one undo step. With nothing edited, Enter just leaves" onClick={mode.finish}>Finish edit</button>
      <button type="button" className="svg-edit-cancel" data-testid={`${testid}-cancel`} onClick={onCancel}
        title={mode.autosave.on ? "Close — the changes are saved already; Undo in the list takes the whole edit back" : "Close and drop this session's changes"}>
        {mode.autosave.on ? "Close" : "Cancel"}
      </button>
    </div>
  );
}

const AUTOSAVE_NOTE: Record<EditMode["autosave"]["status"], string> = { off: "", idle: "", saving: "Saving…", saved: "Saved ✓", failed: "Not saved — the file could not be written" };

/** "Save changes after edit" (Edit settings): every finished change is written to the SVG file at once; says how the last write went. */
function AutosaveToggle({ testid, autosave }: { testid: string; autosave: EditMode["autosave"] }) {
  const { autosave: checked } = useEditSettings();
  if (!autosave.offered) return null;
  const note = AUTOSAVE_NOTE[autosave.status];
  return (
    <label className="svg-edit-autosave" title="Write every change of this image into its SVG file at once: nothing is lost if the app is interrupted. Leaving the image records the whole edit as one undo step">
      <input type="checkbox" data-testid={`${testid}-autosave`} checked={checked} onChange={(e) => setEditSettings({ autosave: e.target.checked })} />
      <span>Save changes after edit</span>
      {note !== "" && <span className={`svg-edit-cutnote${autosave.status === "failed" ? " failed" : ""}`} role="status" data-testid={`${testid}-autosave-note`}>{note}</span>}
    </label>
  );
}

/** Operations on the selected shapes: lines into filled outlines, overlapping fills into pieces. */
function ShapeTools({ testid, none, mode }: { testid: string; none: boolean; mode: EditMode }) {
  return (
    <>
      <button type="button" className="svg-btn tiny" data-testid={`${testid}-expand`} disabled={none} onClick={mode.shapes.expand}
        title="Turn the selected shapes' lines into filled outlines (Ctrl+Shift+E)">◎ Expand stroke</button>
      <button type="button" className="svg-btn tiny" data-testid={`${testid}-divide`} disabled={none} onClick={mode.shapes.divide}
        title="Cut the selected overlapping fills into separate pieces (Ctrl+Shift+D)">◩ Divide</button>
    </>
  );
}

/** What is an object: Split takes the picked lines / pieces out of theirs, Combine makes one of everything picked, Group ties them together. */
function ObjectTools({ testid, st, shapes }: { testid: string; st: EditorState | null; shapes: EditMode["shapes"] }) {
  const none = st === null || st.session.objects.length + st.session.selection.length === 0; // a drawn line is picked by its points alone
  return (
    <>
      <button type="button" className="svg-btn tiny" data-testid={`${testid}-split`} disabled={none} onClick={shapes.split}
        title="Split: the picked lines or pieces become separate objects — a whole object falls apart into its pieces">⑂ Split</button>
      <button type="button" className="svg-btn tiny" data-testid={`${testid}-combine`} disabled={none} onClick={shapes.combine}
        title="Combine everything picked into ONE object">⊕ Combine</button>
      <button type="button" className="svg-btn tiny" data-testid={`${testid}-group`} disabled={none} onClick={shapes.group}
        title="Group whatever is picked — shapes, lines, pieces: a click on one then selects them all (Ctrl+G)">▣ Group</button>
      <button type="button" className="svg-btn tiny" data-testid={`${testid}-ungroup`} disabled={none} onClick={shapes.ungroup}
        title="Ungroup: the group around the selected shapes opens, also one of the file’s own sections, one level per press (Ctrl+Shift+G)">▢ Ungroup</button>
      {shapes.note !== "" && <span className="svg-edit-cutnote" role="status" data-testid={`${testid}-shapes-note`}>{shapes.note}</span>}
    </>
  );
}

/** Isolate mode (the key 0): only the selected objects can be picked, the rest is dimmed; pressed while the mode is on. */
function IsolateButton({ testid, st, onToggle }: { testid: string; st: EditorState | null; onToggle: () => void }) {
  const on = st?.session.locked !== undefined;
  return (
    <button type="button" className={`svg-btn tiny${on ? " danger" : ""}`} aria-pressed={on} data-testid={`${testid}-isolate`}
      disabled={!on && (st?.session.objects.length ?? 0) === 0} onClick={onToggle}
      title="Isolate the selected objects: everything else is dimmed and cannot be picked (0) — again to leave">◉ {on ? "Exit isolate" : "Isolate"}</button>
  );
}

/** The tail cutter, as in Generate SVG's bulk bar but on this artwork: Ctrl+J highlights, Ctrl+L applies. */
function CutTools({ testid, cut }: { testid: string; cut: EditorTailCut }) {
  const prefix = `${testid}-cut`;
  return (
    <>
      <HideMarksButton testid={`${prefix}-hide`} />
      <CutterSettingsButton testid={`${prefix}-settings`} />
      <button type="button" className="svg-btn" data-testid={`${prefix}-run`} onClick={cut.run}
        title="Find the small tails of lines poking through other lines in this artwork and highlight them (Ctrl+J; again turns the preview off) — Ctrl+L cuts them">
        ✂ Cut tails
      </button>
      <button type="button" className="svg-btn success" data-testid={`${prefix}-apply`} disabled={cut.pending === 0} onClick={cut.apply}
        title="Cut the highlighted tails into this artwork (Ctrl+L) — Ctrl+Z undoes, Finish edit saves">
        ✓ Apply{cut.pending > 0 ? ` (${cut.pending})` : ""}
      </button>
      {cut.note !== "" && <span className="svg-edit-cutnote" data-testid={`${prefix}-note`}>{cut.note}</span>}
    </>
  );
}

/** The Layers panel right of the artboard, against the window's edge, while it is switched on. */
function LayersColumn({ testid, source, mode }: { testid: string; source: string; mode: EditMode }) {
  if (!useEditSettings().layers) return null;
  return <EditLayersPanel testid={testid} source={source} st={mode.st} setSt={mode.setSt} />;
}

/** Shows / hides the Layers panel on the right; remembered (Edit settings). */
function LayersToggle({ testid }: { testid: string }) {
  const { layers } = useEditSettings();
  return (
    <button type="button" className={`svg-btn tiny${layers ? " primary" : ""}`} aria-pressed={layers} data-testid={`${testid}-layers-toggle`}
      title="Show / hide the Layers panel: every object, group and layer, topmost first" onClick={() => setEditSettings({ layers: !layers })}>☰ Layers</button>
  );
}

/** The colour of the controls (anchors, handles, the selection box), remembered (Edit settings); ↺ puts the blue back. */
function ControlColor({ testid }: { testid: string }) {
  const { controlColor } = useEditSettings();
  return (
    <label className="svg-edit-control-color" title="The colour of the controls: anchors, handles, the selection box — pick one that stands out on this artwork">
      <span>Controls</span>
      <input type="color" data-testid={`${testid}-control-color`} value={controlColor} onChange={(e) => setEditSettings({ controlColor: e.target.value })} />
      {controlColor !== CONTROL_COLOR_DEFAULT && (
        <button type="button" className="svg-btn tiny" data-testid={`${testid}-control-color-reset`} title="Back to the default blue"
          onClick={() => setEditSettings({ controlColor: CONTROL_COLOR_DEFAULT })}>↺</button>
      )}
    </label>
  );
}

/** The artboard's background: the PREVIEW BG presets or a custom colour, remembered (Edit settings). */
function BoardBg() {
  const { bg } = useEditSettings();
  return <PreviewBgPicker prefix="svg-edit" bg={bg} onBg={(next) => setEditSettings({ bg: next })} />;
}

function ToolButtons({ testid, st, onTool }: { testid: string; st: EditorState | null; onTool: (t: Tool) => void }) {
  const tool = st?.session.tool ?? "select";
  const btn = (t: Tool, glyph: string, title: string) => (
    <button type="button" className={`svg-btn tiny${tool === t ? " primary" : ""}`} data-testid={`${testid}-tool-${t}`}
      aria-pressed={tool === t} disabled={st === null} title={title} onClick={() => onTool(t)}>{glyph}</button>
  );
  return <>{btn("select", "⬉", "Select (V)")}{btn("draw", "✒", "Draw (P)")}{btn("fill", "🪣", "Fill a closed area with the current colour (K) · Alt+click picks a colour, with Shift also saves it")}{btn("eyedrop", "💧", "Eyedropper (I): click a colour — it goes on the selected shapes (fill, or a line's stroke)")}</>;
}

/** Every key the edit mode has, each with a small icon and a short description. */
function Legend({ testid }: { testid: string }) {
  return (
    <div className="svg-edit-legend" data-testid={`${testid}-legend`}>
      {EDIT_HOTKEYS.map((h) => (
        <span key={h.keys} className="svg-edit-key"><span className="svg-edit-key-icon" aria-hidden="true">{h.icon}</span><kbd>{h.keys}</kbd><span>{h.text}</span></span>
      ))}
    </div>
  );
}

/** Asked before unsaved changes are left behind: on the way to another SVG, or (`closing`, Esc) out of the edit mode. */
function LeaveDialog({ testid, closing, onAnswer }: { testid: string; closing: boolean; onAnswer: (c: "save" | "discard" | "stay") => void }) {
  const then = closing ? "leave" : "go";
  return (
    <div className="svg-edit-leave" role="alertdialog" aria-label="Unsaved changes" data-testid={`${testid}-leave`}>
      <p>This artboard has unsaved changes.</p>
      <button type="button" className="svg-btn primary" data-testid={`${testid}-leave-save`} onClick={() => onAnswer("save")}>Save and {then} (Enter)</button>
      <button type="button" className="svg-btn danger" data-testid={`${testid}-leave-discard`} onClick={() => onAnswer("discard")}>Discard and {then}</button>
      <button type="button" className="svg-btn" data-testid={`${testid}-leave-stay`} onClick={() => onAnswer("stay")}>Stay (Esc)</button>
    </div>
  );
}
