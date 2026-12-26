// StockRf123Terms.tsx — what 123RF's "Proceed" agrees to in the user's name, word for word: in the
// window ✔ 123RF submit and, before it does so by itself, in ⏱ Auto upload (RULE 20).

import { RF123_STATEMENTS, RF123_VECTOR_RULE } from "../lib/stockupload/rf123submit";

export default function StockRf123Terms({ intro = "" }: { intro?: string }) {
  return (
    <div className="stock-adobe-terms" data-testid="stock-rf123-terms">
      {intro !== "" && <p>{intro}</p>}
      <p>With <b>Proceed</b> you agree to 123RF’s <a href="https://www.123rf.com/contributor/agreement" target="_blank" rel="noopener noreferrer">Content Contributor Agreement</a>, and you state for all these files:</p>
      <ul>{RF123_STATEMENTS.map((line) => <li key={line}>{line}</li>)}</ul>
      <p>123RF’s rule for vectors: “{RF123_VECTOR_RULE}”</p>
    </div>
  );
}
