// CreativeTitlesNote.tsx — the titles of the products in the confirmation of an upload to Creative Market: how many are too
// long, "Write them now" to see them first, and each one to edit. Not pressed, they are written when the upload starts.
import { useState } from "react";
import { CREATIVE_TITLE_MOST } from "../lib/stockupload/shorttitle";
import type { ExportedItem } from "../lib/stockupload/types";
import CreativeTitleField from "./CreativeTitleField";
import { useCreativeTitles, withoutCreativeTitle } from "./creativetitles";
import { writeCreativeTitles } from "./creativetitlerun";

export default function CreativeTitlesNote({ items }: { items: readonly ExportedItem[] }) {
  const missing = withoutCreativeTitle(items, useCreativeTitles()).length;
  const [open, setOpen] = useState(false), [state, setState] = useState({ busy: false, said: "" });
  const write = async () => {
    setState({ busy: true, said: "" }); setOpen(true);
    const { reason } = await writeCreativeTitles(items);
    setState({ busy: false, said: reason ?? "" });
  };
  return (
    <div className="stock-creative-titles" data-testid="stock-creative-titles">
      {missing > 0 && <p className="svg-warning" data-testid="stock-creative-titles-missing">
        <span>{missing} {missing === 1 ? "title is" : "titles are"} longer than {CREATIVE_TITLE_MOST} characters, the most Creative Market takes. Gemini writes {missing === 1 ? "a short one" : "short ones"} when the upload starts (it gets title and keywords, no picture).</span>
        <button type="button" className="svg-btn tiny" data-testid="stock-creative-titles-write" disabled={state.busy} onClick={() => { void write(); }}>{state.busy ? "Gemini writes…" : "✨ Write now"}</button>
      </p>}
      {state.said !== "" && <p className="svg-error" data-testid="stock-creative-titles-said">{state.said}</p>}
      <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>Titles on Creative Market ({items.length})</summary>
        {open && <div className="stock-creative-titles-list">{items.map((item) => <CreativeTitleField key={item.id} item={item} label={item.record.metadata?.title ?? item.stem} hint={false} />)}</div>}
      </details>
    </div>
  );
}
