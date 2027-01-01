// SvgBuilderIconEditor.tsx — edit an icon right from the artboard (2026-11-15):
// the Generate SVG tab's full-screen editor (SvgPathEditor + the AI source
// panel), on the icon's own SVG in the builder's folder. Finish writes it as one
// undo step (iconedit.ts) and the sheet redraws; ← / → step through the icons
// placed on the artboard (saving first when asked); Cancel drops the session.
import { useMemo } from "react";
import SvgPathEditor from "../svg/pathedit/SvgPathEditor";
import AiSourcePanel from "../svg/pathedit/AiSourcePanel";
import { useImageUrl } from "../svg/useimageurl";
import { useOptionalHistory } from "../state/HistoryProvider";
import { placedOnly } from "../lib/svgBuilder/slots";
import { autosaveIconEdit, recordIconEdit, saveIconEdit } from "./iconedit";
import { onDatabase } from "./sheetworld";
import { useAutosaveSession } from "../svg/pathedit/useEditAutosave";
import { useEditOpening, useEditPast, type EditOpening } from "../svg/pathedit/editpast";
import type { BuilderApi } from "./useSvgBuilder";

/** The icon's AI source image beside its SVG: `<stem>.png`. */
const pngOf = (svgPath: string) => svgPath.replace(/\.svg$/i, ".png");

export default function SvgBuilderIconEditor({ b }: { b: BuilderApi }) {
  const id = b.editingIconId, opening = useEditOpening(id !== null);
  if (id === null) return null;
  return <IconEditorBody key={`${id}:${opening.turn}`} b={b} id={id} opening={opening} />;
}

type IconFile = Pick<Parameters<typeof recordIconEdit>[0], "id" | "svgPath" | "label" | "push">;

/** "Save changes after edit" on this icon's file: written at once, one undo step when the icon is left. `offered`: not on
 * 🗄 Database, where Finish saves, once (2026-12-27): every save is a line of its history. */
function useIconAutosave(svg: string | undefined, file: IconFile | null) {
  const session = useAutosaveSession(svg, {
    write: (markup) => (file === null ? Promise.resolve(false) : autosaveIconEdit(file.svgPath, markup)),
    record: (before, after) => { if (file !== null) recordIconEdit({ ...file, before, after }); },
  });
  return { ...session, offered: onDatabase() ? undefined : session.autosave };
}

/** The picture the icon was drawn from; the database (2026-12-28) keeps none. */
const aiSource = (b: BuilderApi, url: string | null, name: string) => (b.libraryRepo !== null ? undefined : <AiSourcePanel url={url} name={name} testid="builder-icon-edit-ai" />);

/** The icon's file as it was saved before, for Ctrl+Z beyond the window's own changes (2027-01-01). */
const useIconPast = (b: BuilderApi, icon: { asset: { svgPath: string } | null; svg: string | undefined; opened: string | null }, opening: EditOpening) =>
  useEditPast({ svgPath: icon.asset?.svgPath ?? "", file: icon.svg ?? null, opened: icon.opened, opening, open: (to) => b.actions.openIconEditor(to) });

function IconEditorBody({ b, id, opening }: { b: BuilderApi; id: string; opening: EditOpening }) {
  const hist = useOptionalHistory();
  const rootRef = useMemo(() => ({ current: b.root }), [b.root]);
  const asset = b.assets.find((a) => a.id === id) ?? null;
  const aiUrl = useImageUrl(rootRef, asset === null ? "" : pngOf(asset.svgPath));
  const svg = b.svgTexts[id];
  const ids = [...new Set(placedOnly(b.checked))], at = ids.indexOf(id);
  const close = () => b.actions.openIconEditor(null);
  const auto = useIconAutosave(svg, asset === null || hist === null ? null : { id, svgPath: asset.svgPath, label: asset.label, push: hist.push });
  const past = useIconPast(b, { asset, svg, opened: auto.source }, opening);
  const save = async (markup: string) => auto.save(markup) ?? (markup === svg || (asset !== null && svg !== undefined && hist !== null
    && saveIconEdit({ id, svgPath: asset.svgPath, label: asset.label, before: svg, after: markup, push: hist.push })));
  const onGo = (dir: 1 | -1, markup: string | null) => {
    const to = ids[at + dir];
    void (async () => {
      if (!(await (markup === null ? auto.discard() : save(markup)))) return; // a failed write keeps the editor open
      if (to !== undefined) b.actions.openIconEditor(to);
    })();
  };
  const label = asset === null ? id : `${asset.label} SVG v${asset.version}`;
  return <div className="svg-edit-modal" role="dialog" aria-modal="true" aria-label={`Edit ${label}`} data-testid="builder-icon-editor">
    {asset === null || past.source === null
      ? <div className="svg-edit-waiting"><p>{asset === null ? "This icon is no longer in the library." : "Reading the SVG…"}</p>
        <button type="button" className="svg-edit-cancel" data-testid="builder-icon-editor-close" onClick={close}>Close</button></div>
      : <SvgPathEditor source={past.source} past={past} testid={`builder-icon-edit-${id}`} label={label} onAutoSave={auto.offered}
          onFinish={(m) => { void save(m).then((ok) => { if (ok) close(); }); }} onCancel={close}
          nav={{ canPrev: at > 0, canNext: at >= 0 && at < ids.length - 1, position: `${at + 1} / ${ids.length} · ${label}`, onGo }}
          aside={aiSource(b, aiUrl, asset.label)} />}
  </div>;
}
