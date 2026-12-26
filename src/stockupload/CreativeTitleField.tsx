// CreativeTitleField.tsx — the short title one product gets on Creative Market: typed by hand or written by Gemini, kept in
// the database only. In the row's Metadata, and in the confirmation of an upload (CreativeTitlesNote).
import { useState } from "react";
import { cleanTitle, CREATIVE_TITLE_MOST } from "../lib/stockupload/shorttitle";
import { creativeTitleOf, saveCreativeTitles, useCreativeTitles, type TitledItem } from "./creativetitles";
import { writeCreativeTitles } from "./creativetitlerun";

export default function CreativeTitleField({ item, label = "Creative Market title", hint = true }: { item: TitledItem; label?: string; hint?: boolean }) {
  const kept = creativeTitleOf(item, useCreativeTitles()) ?? "";
  /** What is typed and not kept, because it is too long. */
  const [typed, setTyped] = useState<string | null>(null);
  const [state, setState] = useState({ busy: false, said: "" });
  const shown = typed ?? kept, n = cleanTitle(shown).length, long = n > CREATIVE_TITLE_MOST;
  const edit = (value: string) => { setTyped(value); if (cleanTitle(value).length <= CREATIVE_TITLE_MOST) saveCreativeTitles([[item, value]]); };
  const write = async () => {
    setState({ busy: true, said: "" });
    const { reason } = await writeCreativeTitles([item], { again: true });
    if (reason === null) setTyped(null);
    setState({ busy: false, said: reason ?? "" });
  };
  return (
    <div className="svg-field up-meta-field stock-creative-title" data-testid={`stock-creative-title-field-${item.id}`}>
      <span className="svg-label">{label} · <span className={long ? "svg-error" : undefined} data-testid={`stock-creative-title-count-${item.id}`}>{n} / {CREATIVE_TITLE_MOST}</span></span>
      <input className="svg-input" type="text" aria-label={label} data-testid={`stock-creative-title-${item.id}`} value={shown} placeholder="None yet: Gemini writes one before the upload" onChange={(e) => edit(e.target.value)} onBlur={() => { if (!long) setTyped(null); }} />
      <button type="button" className="svg-btn tiny" data-testid={`stock-creative-title-write-${item.id}`} disabled={state.busy} title="Gemini gets the title and keywords, no picture" onClick={() => { void write(); }}>{state.busy ? "…" : "✨ Gemini"}</button>
      {long && <small className="svg-error">Too long, not kept: Creative Market takes {CREATIVE_TITLE_MOST} characters.</small>}
      {state.said !== "" && <small className="svg-error" data-testid={`stock-creative-title-said-${item.id}`}>{state.said}</small>}
      {hint && <small className="up-hint">Only for Creative Market. Kept in the database, never in the files.</small>}
    </div>
  );
}
