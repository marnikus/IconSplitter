// variantview.ts — how AI-source variants are picked (2026-12-03, user): "grid"
// (the default) shows every variant at once in the preview (ui/VariantGrid);
// "chips" is the earlier single preview with the original / v1 … chips under
// it. One global choice for every tab, stored per browser; anything but
// "chips" reads as the grid.

import { useSyncExternalStore } from "react";
import { readKey, writeKey } from "../state/safestorage";

export type VariantView = "grid" | "chips";
export const VARIANT_VIEW_KEY = "iconSplitter.ui.variantView.v1";

const listeners = new Set<() => void>();

export function variantView(): VariantView {
  return readKey(VARIANT_VIEW_KEY) === "chips" ? "chips" : "grid";
}

export function setVariantView(view: VariantView): void {
  writeKey(VARIANT_VIEW_KEY, view);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useVariantView(): VariantView {
  return useSyncExternalStore(subscribe, variantView, variantView);
}
