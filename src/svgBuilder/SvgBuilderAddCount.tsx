// SvgBuilderAddCount.tsx — the count beside ＋ Artboard (2026-11-30,
// actions/batchartboards.ts). The field keeps what is typed, so clearing it to
// type another number never snaps back; only a whole number 1–50 is committed,
// and leaving the field shows the committed number again.
import { useState } from "react";
import { ADD_COUNT_MAX } from "./prefsstore";

const valid = (text: string): number | null => {
  const n = Number(text);
  return text.trim() !== "" && Number.isInteger(n) && n >= 1 && n <= ADD_COUNT_MAX ? n : null;
};

/** "＋ Artboard" / "＋ 6 Artboards"; "＋ Add artboard" / "＋ Add 3 artboards". */
export function addArtboardLabel(n: number, word: "Artboard" | "Add artboard"): string {
  if (n <= 1) return `＋ ${word}`;
  return word === "Artboard" ? `＋ ${n} Artboards` : `＋ Add ${n} artboards`;
}

export default function AddCountField({ value, onCommit }: { value: number; onCommit: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  return <input type="number" min={1} max={ADD_COUNT_MAX} step={1} className="bld-editing-count" data-testid="builder-artboard-count"
    value={text ?? String(value)} aria-label="How many artboards ＋ Artboard makes"
    title="How many artboards one click makes — 2 or more: full sheets, all icons different, least used first"
    onChange={(e) => { setText(e.target.value); const n = valid(e.target.value); if (n !== null && n !== value) onCommit(n); }}
    onBlur={() => setText(null)} />;
}
