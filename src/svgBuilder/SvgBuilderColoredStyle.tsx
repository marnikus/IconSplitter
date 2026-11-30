// SvgBuilderColoredStyle.tsx — "Colored icons" under Icon style (2026-11-23).
// Icons of a registered style (Colored wiggle …) keep their own paints; here the
// sheet can set their strokes' colour and width and their fills' colour — each
// left empty keeps every icon's own (↺). Strokes and fills never mix, and the
// outlined (line-stroke) icons above never change here. Since 2026-11-30 each
// STYLE has its own colours (lib/svgBuilder/stylepaints.ts): pick the style,
// then its settings — another style never changes with it.
import { useState } from "react";
import { RANGES, clampTo } from "../lib/svgBuilder/ranges";
import { stylePaintOf, withStylePaint, type StylePaint } from "../lib/svgBuilder/stylepaints";
import type { SheetConfig } from "../lib/svgBuilder/types";
import type { Edit } from "./SvgBuilderCustomize";
import { Field } from "./SvgBuilderFields";

type Icons = SheetConfig["icons"];
/** Where a colour picker starts while each icon keeps its own colour. */
const OWN_START = "#7A869A";

interface Props { i: Icons; edit: Edit; styles: ReadonlyArray<readonly [string, string]> }

export default function ColoredIconStyle({ i, edit, styles }: Props) {
  const [picked, setPicked] = useState(styles[0]?.[0] ?? "");
  const style = styles.some(([s]) => s === picked) ? picked : styles[0]?.[0] ?? "";
  if (style === "") return null;
  const p = stylePaintOf(i, style);
  const set = (patch: Partial<StylePaint>, gesture = false) => edit("icons", { styles: withStylePaint(i, style, patch).styles }, gesture);
  return <div className="bld-colored" data-testid="builder-colored-icons">
    <p className="bld-info">◐ Colored icons — each style its own colours</p>
    <Field label="Style">
      <select className="svg-input" data-testid="builder-colored-style" aria-label="Colored icons: which style" value={style} onChange={(e) => setPicked(e.target.value)}>
        {styles.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </Field>
    <OwnColor label="Stroke color" own="Own stroke colors" value={p.stroke} testid="builder-colored-stroke" onChange={(stroke) => set({ stroke })} />
    <OwnWidth width={p.width} pen={i.strokeWidth} onChange={(width, gesture) => set({ width }, gesture)} />
    <OwnColor label="Fill color" own="Own fill colors" value={p.fill} testid="builder-colored-fill" onChange={(fill) => set({ fill })} />
  </div>;
}

function OwnColor({ label, own, value, testid, onChange }: { label: string; own: string; value: string; testid: string; onChange: (v: string) => void }) {
  return <Field label={label} aside={value === "" ? <span className="bld-hint">{own}</span> : <code className="bld-hex">{value}</code>}>
    <div className="bld-own-row">
      <input type="color" className="bld-picker" data-testid={testid} aria-label={`Colored icons: ${label.toLowerCase()}`}
        value={(value || OWN_START).toLowerCase()} onChange={(e) => onChange(e.target.value.toUpperCase())} />
      {value !== "" && <button type="button" className="svg-btn tiny" data-testid={`${testid}-own`} onClick={() => onChange("")}>↺ {own}</button>}
    </div>
  </Field>;
}

function OwnWidth({ width, pen, onChange }: { width: number; pen: number; onChange: (w: number, gesture: boolean) => void }) {
  const own = width === 0;
  const range = RANGES.strokeWidth;
  return <Field label="Stroke width" aside={<span className="bld-pill" data-testid="builder-colored-width-value">{own ? "own" : `${width.toFixed(1)}px`}</span>}>
    <input type="range" className="bld-range" data-testid="builder-colored-width" aria-label="Colored icons: stroke width" min={range.min} max={range.max} step={range.step}
      value={own ? pen : width} onChange={(e) => onChange(clampTo(range, Number(e.target.value)), true)} />
    {!own && <button type="button" className="svg-btn tiny" data-testid="builder-colored-width-own" onClick={() => onChange(0, false)}>↺ Own stroke widths</button>}
  </Field>;
}
