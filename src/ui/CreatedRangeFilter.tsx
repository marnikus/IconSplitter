// CreatedRangeFilter.tsx — the one "Created" From–to filter of SVG to upload, Upload and the builder's Final
// artboards (2026-12-29, user: "add in tabs new sorting option (date creating - range to sort group of created
// icons)"). A button that says what is picked and a small popover: the quick picks, From and To (local days,
// both inclusive) and Clear; Escape or a press outside closes it (ui/usedismiss, as ui/MultiSelect).
// Handles: `<testid>` (button), `<testid>-menu`, `-from`, `-to`, `-pick-<key>`, `-clear`. The rules live in
// lib/createdrange; this only draws them.
import { useRef, useState } from "react";
import { useDismiss } from "./usedismiss";
import { CREATED_PICKS, createdLabel, isAnyCreated, parseCreatedRange, pickRange, type CreatedRange } from "../lib/createdrange";

export interface CreatedRangeFilterProps {
  testid: string;
  value: CreatedRange;
  onChange: (next: CreatedRange) => void;
}

export default function CreatedRangeFilter(p: CreatedRangeFilterProps) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  const close = useRef(() => setOpen(false)).current;
  useDismiss(box, open, close);
  const label = createdLabel(p.value, new Date());
  return (
    <div className="svg-field multi-select created-range" ref={box}>
      <span className="svg-label">Created</span>
      <button type="button" className="svg-input multi-select-trigger" data-testid={p.testid} aria-label="Created between"
        aria-haspopup="dialog" aria-expanded={open} title={label} data-any={isAnyCreated(p.value)} onClick={() => setOpen((o) => !o)}>
        <span className="multi-select-text">{label.replace(/^Created: /, "")}</span><span aria-hidden="true">▾</span>
      </button>
      {open && <RangeMenu p={p} />}
    </div>
  );
}

function RangeMenu({ p }: { p: CreatedRangeFilterProps }) {
  const set = (patch: Partial<CreatedRange>) => p.onChange(parseCreatedRange({ ...p.value, ...patch }));
  return (
    <div className="multi-select-menu created-range-menu" role="dialog" aria-label="Created between" data-testid={`${p.testid}-menu`}>
      <div className="created-range-picks">
        {CREATED_PICKS.map(([key, text]) => (
          <button key={key} type="button" className="svg-btn ghost tiny" data-testid={`${p.testid}-pick-${key}`}
            onClick={() => p.onChange(pickRange(key, new Date()))}>{text}</button>
        ))}
      </div>
      <DayField label="From" testid={`${p.testid}-from`} value={p.value.from} onChange={(from) => set({ from })} />
      <DayField label="To" testid={`${p.testid}-to`} value={p.value.to} onChange={(to) => set({ to })} />
      <button type="button" className="svg-btn" data-testid={`${p.testid}-clear`} disabled={isAnyCreated(p.value)}
        onClick={() => p.onChange(parseCreatedRange(null))}>Clear</button>
    </div>
  );
}

function DayField({ label, testid, value, onChange }: { label: string; testid: string; value: string | null; onChange: (day: string | null) => void }) {
  return (
    <label className="created-range-day">
      <span>{label}</span>
      <input type="date" className="svg-input" data-testid={testid} aria-label={`Created ${label.toLowerCase()}`}
        value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)} />
    </label>
  );
}
