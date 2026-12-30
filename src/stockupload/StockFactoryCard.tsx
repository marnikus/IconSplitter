// StockFactoryCard.tsx — one saved upload factory: what every line would send
// now, the sum, and ▶ Run. The plan is drawn when the card is shown and handed
// to the run as it is, so the numbers beside the button are what is sent.

import { useMemo } from "react";
import { fileNames } from "../lib/stockupload/filegate";
import type { UploadFormatKey } from "../lib/stockupload/types";
import { fmtBytes } from "../selection/fmt";
import { planFactory, type FactoryPlan, type LinePlan, type StockPool } from "./factorydraw";
import { lineText, type UploadFactory } from "./factorymodel";
import type { FactoriesApi } from "./StockFactoryDialog";
import type { StockUploadApi } from "./useStockUpload";

const FORMAT_NAMES: Record<UploadFormatKey, string> = { raster: "JPG/PNG", svg: "SVG", eps: "EPS", zip: "ZIP" };

/** "15 of 320 ready", or how far a line falls short; then what was left out and why. */
export function LineReady({ line, testid }: { line: LinePlan; testid?: string }) {
  const short = line.icons < line.line.count;
  const told: ReadonlyArray<readonly [number, string]> = [
    [line.taken, "taken by a line above"], [line.notKnown, "the shop may have already: look there"], [line.deletedIcon, "with a deleted or declined icon"],
    [line.notRenamed, "not renamed for upload"], [line.noMetadata, "without accepted metadata"], [line.noFile, `without ${fileNames(line.lacks)}`],
  ];
  const left = [...(line.again > 0 ? [`↻ ${line.again} for a second attempt`] : []), ...told.filter(([n]) => n > 0).map(([n, words]) => `${n} ${words}`)];
  return (
    <span className="stock-factory-ready" data-testid={testid}>
      <b className={short ? "is-short" : ""}>{short ? `only ${line.icons} of the ${line.line.count} are ready` : `${line.icons} of ${line.ready} ready`}</b>
      {left.length > 0 && <small>{` · ${left.join(" · ")}`}</small>}
    </span>
  );
}

function sumText(plan: FactoryPlan): string {
  const n = (k: number, word: string) => `${k} ${word}${k === 1 ? "" : "s"}`;
  return `Sends ${n(plan.icons, "icon")} · ${n(plan.files, "file")} · ${fmtBytes(plan.bytes)} to ${plan.stock.name} — ${plan.formats.map((f) => FORMAT_NAMES[f]).join(", ")}`;
}

function whyNot(g: StockUploadApi, plan: FactoryPlan | null): string | null {
  if (plan === null) return "This stock was removed from the app — copy the factory to another one.";
  if (g.model.uploading) return "An upload is running — it can start when that ends.";
  return plan.problem;
}

interface CardProps { g: StockUploadApi; api: FactoriesApi; factory: UploadFactory; pool: StockPool | null }

function CardActions({ g, api, factory, plan, blocked }: Omit<CardProps, "pool"> & { plan: FactoryPlan | null; blocked: boolean }) {
  const id = factory.id;
  return (
    <span className="stock-factory-actions">
      <button type="button" className="svg-btn tiny primary" data-testid={`stock-factory-run-${id}`} disabled={blocked}
        title="Uploads what is shown below now — no second question. Cancel is in the progress bar."
        onClick={() => { if (plan !== null) g.runFactory(factory, plan); }}>▶ Run</button>
      <button type="button" className="svg-btn tiny" data-testid={`stock-factory-edit-${id}`} disabled={plan === null} onClick={() => api.edit(factory)}>✎ Edit</button>
      <button type="button" className="svg-btn tiny" data-testid={`stock-factory-duplicate-${id}`} title="The same lines once more for this stock, under a new name" disabled={plan === null} onClick={() => api.duplicate(factory)}>⧉ Duplicate</button>
      <select className="svg-input stock-factory-copy" data-testid={`stock-factory-copy-${id}`} aria-label={`Copy “${factory.name}” to a stock`} value=""
        onChange={(e) => { if (e.target.value !== "") api.copyTo(factory, e.target.value); }}>
        <option value="">→ Copy to…</option>
        {g.presetState.presets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <button type="button" className="svg-btn tiny" data-testid={`stock-factory-remove-${id}`} title="Removes this factory (Undo brings it back)" onClick={() => api.remove(factory)}>🗑 Remove</button>
    </span>
  );
}

export default function StockFactoryCard({ g, api, factory, pool }: CardProps) {
  const plan = useMemo(() => (pool === null ? null : planFactory(factory, pool)), [factory, pool]);
  const why = whyNot(g, plan);
  return (
    <li className="stock-factory-card" data-testid={`stock-factory-${factory.id}`}>
      <header><strong>{factory.name}</strong><CardActions g={g} api={api} factory={factory} plan={plan} blocked={why !== null} /></header>
      <ol className="stock-factory-lines">
        {factory.lines.map((line, k) => (
          <li key={line.id}><span>{lineText(line, g.rowBadges.catalog)} <b>· {line.count} random</b></span>{plan !== null && <LineReady line={plan.lines[k]} />}</li>
        ))}
      </ol>
      {plan !== null && plan.files > 0 && <p className="stock-factory-sum" data-testid={`stock-factory-sum-${factory.id}`}>{sumText(plan)}</p>}
      {why !== null && <p className="svg-warning" data-testid={`stock-factory-why-${factory.id}`}>{why}</p>}
      {plan?.warnings.map((w) => <p key={w} className="svg-warning">⚠ {w}</p>)}
    </li>
  );
}
