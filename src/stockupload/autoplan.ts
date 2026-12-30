// autoplan.ts — what ⏱ Auto upload sends: the stock's chosen factory, its lines
// repeated as many times as the user asked, as ONE plan, so no icon goes twice.

import { useMemo, useSyncExternalStore } from "react";
import { autoSiteOf, type AutoSettings, type AutoStockId } from "./automodel";
import type { AutoForecast } from "./autowords";
import { planFactory, stockPool, type FactoryPlan } from "./factorydraw";
import type { UploadFactory } from "./factorymodel";
import { getStockFactories, subscribeStockFactories } from "./factorystore";
import { firstFor } from "./secondtrymarks";
import type { StockUploadApi } from "./useStockUpload";

export interface AutoWish extends Pick<AutoSettings, "factoryId" | "times"> { stock: AutoStockId }

export type AutoPlan = { factory: UploadFactory; plan: FactoryPlan } | { problem: string };
type Source = Pick<StockUploadApi, "items" | "presetState" | "rowBadges"> & { combine: boolean };

export const factoriesOf = (factories: readonly UploadFactory[], stock: AutoStockId): UploadFactory[] => factories.filter((f) => f.stockId === stock);

function planOf(src: Source, factories: readonly UploadFactory[], { stock: id, factoryId, times }: AutoWish): AutoPlan {
  const factory = factoriesOf(factories, id).find((f) => f.id === factoryId);
  const stock = src.presetState.presets.find((p) => p.id === id);
  if (factory === undefined) return { problem: "the chosen factory is not there any more — choose one in Settings" };
  if (stock === undefined) return { problem: `${autoSiteOf(id).name} was removed from the app’s stocks` };
  const plan = planFactory({ lines: Array.from({ length: times }, () => factory.lines).flat() }, stockPool(stock, { ...src, first: firstFor(id) }));
  return plan.problem === null ? { factory, plan } : { problem: plan.problem };
}

/** Drawn now, from what is listed and not on that stock yet. */
export function planAutoUpload(g: StockUploadApi, wish: AutoWish): AutoPlan {
  const { items, presetState, rowBadges } = g;
  return planOf({ items, presetState, rowBadges, combine: g.model.prefs.combineTitleDescription }, getStockFactories().factories, wish);
}

/** What the next upload would add; null while one runs (every file changes the badges) or when it is not asked. */
export function useAutoForecast(g: StockUploadApi, { stock, factoryId, times }: Omit<AutoWish, "times"> & { times: number | null }): AutoForecast | null {
  const { factories } = useSyncExternalStore(subscribeStockFactories, getStockFactories);
  const { items, presetState, rowBadges } = g, { uploading, prefs: { combineTitleDescription: combine } } = g.model;
  return useMemo(() => {
    if (times === null || uploading) return null;
    const got = planOf({ items, presetState, rowBadges, combine }, factories, { stock, factoryId, times });
    if ("problem" in got) return { name: "", icons: 0, files: 0, problem: got.problem };
    return { name: got.factory.name, icons: got.plan.icons, files: got.plan.files, problem: null };
  }, [items, presetState, rowBadges, combine, factories, stock, factoryId, times, uploading]);
}
