// autoplan.ts — what ⏱ Auto upload sends: the chosen Adobe factory, its lines
// repeated as many times as the user asked, as ONE plan, so no icon goes twice.

import { useMemo, useSyncExternalStore } from "react";
import type { AutoSettings } from "./automodel";
import type { AutoForecast } from "./autowords";
import { ADOBE_STOCK_ID } from "./declinedmarks";
import { planFactory, stockPool, type FactoryPlan } from "./factorydraw";
import type { UploadFactory } from "./factorymodel";
import { getStockFactories, subscribeStockFactories } from "./factorystore";
import type { StockUploadApi } from "./useStockUpload";

export type AutoPlan = { factory: UploadFactory; plan: FactoryPlan } | { problem: string };
type Source = Pick<StockUploadApi, "items" | "presetState" | "rowBadges"> & { combine: boolean };

export const adobeFactories = (factories: readonly UploadFactory[]): UploadFactory[] => factories.filter((f) => f.stockId === ADOBE_STOCK_ID);

function planOf(src: Source, factories: readonly UploadFactory[], { factoryId, times }: Pick<AutoSettings, "factoryId" | "times">): AutoPlan {
  const factory = adobeFactories(factories).find((f) => f.id === factoryId);
  const stock = src.presetState.presets.find((p) => p.id === ADOBE_STOCK_ID);
  if (factory === undefined) return { problem: "the chosen factory is not there any more — choose one in Settings" };
  if (stock === undefined) return { problem: "Adobe Stock was removed from the app’s stocks" };
  const plan = planFactory({ lines: Array.from({ length: times }, () => factory.lines).flat() }, stockPool(stock, src));
  return plan.problem === null ? { factory, plan } : { problem: plan.problem };
}

/** Drawn now, from what is listed and not on Adobe Stock yet. */
export function planAutoUpload(g: StockUploadApi, settings: AutoSettings): AutoPlan {
  const { items, presetState, rowBadges } = g;
  return planOf({ items, presetState, rowBadges, combine: g.model.prefs.combineTitleDescription }, getStockFactories().factories, settings);
}

/** What the next upload would add; null while one runs (every file changes the badges) or when it is not asked. */
export function useAutoForecast(g: StockUploadApi, factoryId: string, times: number | null): AutoForecast | null {
  const { factories } = useSyncExternalStore(subscribeStockFactories, getStockFactories);
  const { items, presetState, rowBadges } = g, { uploading, prefs: { combineTitleDescription: combine } } = g.model;
  return useMemo(() => {
    if (times === null || uploading) return null;
    const got = planOf({ items, presetState, rowBadges, combine }, factories, { factoryId, times });
    if ("problem" in got) return { name: "", icons: 0, files: 0, problem: got.problem };
    return { name: got.factory.name, icons: got.plan.icons, files: got.plan.files, problem: null };
  }, [items, presetState, rowBadges, combine, factories, factoryId, times, uploading]);
}
