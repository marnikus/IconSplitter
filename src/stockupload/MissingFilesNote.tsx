// MissingFilesNote.tsx — the error on a row that cannot go to a stock because a file is missing (2026-12-25,
// lib/stockupload/filegate.ts; user: "if something is missing, give an error for this row"). Said for the stocks the
// app sends to: the ticked ones and the ones with an upload factory. A stock the row is on already says nothing.
import { useMemo, useSyncExternalStore } from "react";
import { fileNames, formatsOf, missingFormats } from "../lib/stockupload/filegate";
import { isSheetItem } from "../lib/stockupload/itemstyle";
import type { ExportedItem, StockFormatFlags, StockFtpPreset, StockPresetState, UploadFormatKey } from "../lib/stockupload/types";
import { badgesOf, type RowBadgeState } from "../lib/upload/rowbadge";
import { ownBadgeIds } from "./factorydraw";
import { getStockFactories, subscribeStockFactories } from "./factorystore";

/** A stock, the files it wants, and the badges that say "is there". */
export interface WantedFiles { stock: StockFtpPreset; formats: StockFormatFlags; badges: ReadonlySet<string | undefined> }

export function useWantedFiles(state: StockPresetState, rowBadges: RowBadgeState): readonly WantedFiles[] {
  const { factories } = useSyncExternalStore(subscribeStockFactories, getStockFactories);
  return useMemo(() => state.presets
    .filter((p) => state.checkedTargets.includes(p.id) || factories.some((f) => f.stockId === p.id))
    .map((stock) => ({ stock, formats: formatsOf(state, stock.id), badges: ownBadgeIds(stock, rowBadges) })), [state, rowBadges, factories]);
}

interface Lack { lacks: UploadFormatKey[]; stocks: string[] }

/** What is missing for whom: one entry for stocks that miss the same. */
function lacksOf(item: ExportedItem, wanted: readonly WantedFiles[], badges: RowBadgeState): Lack[] {
  const out = new Map<string, Lack>();
  const mine = badgesOf(badges, item.id);
  for (const { stock, formats, badges: own } of wanted) {
    if (mine.some((b) => own.has(b))) continue;
    const lacks = missingFormats(item, formats, stock);
    if (lacks.length === 0) continue;
    const same = out.get(lacks.join()) ?? { lacks, stocks: [] };
    same.stocks.push(stock.name);
    out.set(lacks.join(), same);
  }
  return [...out.values()];
}

/** Where the missing file comes from. */
function howTo(item: ExportedItem, lacks: readonly UploadFormatKey[]): string {
  if (isSheetItem(item) && lacks.includes("raster")) {
    return "An artboard's export folder has a PNG at most. Press 🗄 Save to DB in SVG builder and switch this tab to 🗄 Database: there the JPG is drawn from the SVG";
  }
  return `Export it again with ${lacks.map((f) => (f === "raster" ? "Export JPEG" : `Export ${fileNames([f])}`)).join(" and ")} switched on`;
}

export default function MissingFilesNote({ item, wanted, rowBadges }: { item: ExportedItem; wanted: readonly WantedFiles[]; rowBadges: RowBadgeState }) {
  return lacksOf(item, wanted, rowBadges).map(({ lacks, stocks }) => (
    <div key={lacks.join()} className="svg-error stock-incomplete" data-testid={`stock-incomplete-${item.id}`} title={howTo(item, lacks)}>
      ✗ No {fileNames(lacks)} — it will not be uploaded to {stocks.join(", ")}
    </div>
  ));
}
