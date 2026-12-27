// CreativeTitlesNote.tsx — the titles of the products in the confirmation of an upload to Creative Market. Those that are
// too long get a short one from Gemini as soon as it opens (user, 2026-12-27: "do generation automatically"), and each one
// can be edited. An upload that starts before the answer waits for it.
import { useEffect, useRef, useState } from "react";
import { CREATIVE_TITLE_MOST } from "../lib/stockupload/shorttitle";
import type { ExportedItem } from "../lib/stockupload/types";
import CreativeTitleField from "./CreativeTitleField";
import { useCreativeTitles, withoutCreativeTitle } from "./creativetitles";
import { writeCreativeTitles } from "./creativetitlerun";

function Missing({ n, busy, onWrite }: { n: number; busy: boolean; onWrite: () => void }) {
  if (busy) return <p className="svg-warning" role="status" data-testid="stock-creative-titles-missing"><span>✨ Gemini is writing {n} short {n === 1 ? "title" : "titles"}… (it gets title and keywords, no picture)</span></p>;
  return (
    <p className="svg-warning" data-testid="stock-creative-titles-missing">
      <span>{n} {n === 1 ? "title is" : "titles are"} longer than {CREATIVE_TITLE_MOST} characters, the most Creative Market takes.</span>
      <button type="button" className="svg-btn tiny" data-testid="stock-creative-titles-write" onClick={onWrite}>✨ Write {n === 1 ? "it" : "them"}</button>
    </p>
  );
}

export default function CreativeTitlesNote({ items }: { items: readonly ExportedItem[] }) {
  const missing = withoutCreativeTitle(items, useCreativeTitles()).length;
  const [open, setOpen] = useState(missing > 0), [state, setState] = useState({ busy: missing > 0, said: "" });
  const write = async () => { const { reason } = await writeCreativeTitles(items); setState({ busy: false, said: reason ?? "" }); };
  /** Only when it opens: a title emptied by hand later is about to be typed. */
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    if (missing > 0) void write();
  });
  return (
    <div className="stock-creative-titles" data-testid="stock-creative-titles">
      {missing > 0 && <Missing n={missing} busy={state.busy} onWrite={() => { setState({ busy: true, said: "" }); setOpen(true); void write(); }} />}
      {state.said !== "" && <p className="svg-error" data-testid="stock-creative-titles-said">{state.said}</p>}
      <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>Titles on Creative Market ({items.length})</summary>
        {open && <div className="stock-creative-titles-list">{items.map((item) => <CreativeTitleField key={item.id} item={item} label={item.record.metadata?.title ?? item.stem} hint={false} />)}</div>}
      </details>
    </div>
  );
}
