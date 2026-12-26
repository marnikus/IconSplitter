// StockCreativeResult.tsx — the window at the end of a Creative Market run: every product with what
// became of it, a link to it, and the keywords the site does not have as tags.
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { AdobeEnd } from "../lib/stockupload/adobewebclient";
import { CREATIVE_PRODUCTS_URL, type CreativeMade } from "../lib/stockupload/creativemarket";
import { creativeResultOf } from "./creativewords";

const ORIGIN = new URL(CREATIVE_PRODUCTS_URL).origin;
const STATES: Record<CreativeMade["state"], string> = { draft: "Draft", published: "Published", failed: "Not made", unknown: "Not known" };

function Tags({ tags, what }: { tags: readonly string[]; what: string }) {
  return tags.length === 0 ? null : <details><summary>{tags.length} {what}</summary>{tags.join(", ")}</details>;
}

function Product({ p }: { p: CreativeMade }) {
  return (
    <li data-testid="stock-creative-product" data-state={p.state}>
      <b>{STATES[p.state]}</b> <span>{p.title}</span>
      {p.state === "draft" && p.path !== "" && <> <a href={`${ORIGIN}${p.path}`} target="_blank" rel="noopener noreferrer">open it ↗</a></>}
      {p.note !== "" && <span> — {p.note}</span>}
      <Tags tags={p.unknownTags} what="keywords are no tags there" />
      <Tags tags={p.leftTags} what="keywords did not fit any more" />
    </li>
  );
}

export default function StockCreativeResult({ end, onClose }: { end: AdobeEnd; onClose: () => void }) {
  const view = creativeResultOf(end), box = useRef<HTMLElement>(null);
  useEffect(() => { box.current?.focus(); }, []); // the window, not a button: a key typed elsewhere must not close it
  return createPortal(
    <div className="svg-backdrop stock-adobe-result-layer" data-testid="stock-creative-result-backdrop" onClick={onClose}>
      <section ref={box} tabIndex={-1} className="svg-modal wide" role="dialog" aria-modal="true" aria-labelledby="stock-creative-result-title" data-testid="stock-creative-result"
        data-good={view.good} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
        <header className="svg-modal-head"><h2 id="stock-creative-result-title">{view.good ? "✓" : "!"} {view.title}</h2></header>
        <div className="svg-modal-body stock-adobe-body">
          {view.hint !== null && <p data-testid="stock-creative-result-hint">{view.hint}</p>}
          {view.rows.length > 0 && <ul className="stock-adobe-why">{view.rows.map((p) => <Product key={p.id} p={p} />)}</ul>}
        </div>
        <footer className="svg-modal-foot stock-adobe-foot">
          <a className="svg-btn" data-testid="stock-creative-products" href={CREATIVE_PRODUCTS_URL} target="_blank" rel="noopener noreferrer">↗ Products on Creative Market</a>
          <button type="button" className="svg-btn primary" data-testid="stock-creative-result-close" onClick={onClose}>Close</button>
        </footer>
      </section>
    </div>, document.body);
}
