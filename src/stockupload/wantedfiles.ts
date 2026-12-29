// wantedfiles.ts — which files the stocks the app sends to want, and what a package lacks of them (2026-12-25, moved here from
// MissingFilesNote.tsx when the order "Problems first" needed it too, 2026-12-29).
import { useMemo, useSyncExternalStore } from "react";
import { formatsOf, missingFormats } from "../lib/stockupload/filegate";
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

export interface Lack { lacks: UploadFormatKey[]; stocks: string[] }

/** What is missing for whom: one entry for stocks that miss the same. */
export function lacksOf(item: ExportedItem, wanted: readonly WantedFiles[], badges: RowBadgeState): Lack[] {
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
