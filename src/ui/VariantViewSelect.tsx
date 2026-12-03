// VariantViewSelect.tsx — the top bar's "Variants" drop list (2026-12-03): the
// AI-source variant grid or the earlier preview with version chips, for every
// tab that picks AI-source variants (ui/variantview).

import { setVariantView, useVariantView, type VariantView } from "./variantview";

export default function VariantViewSelect() {
  const view = useVariantView();
  return (
    <label className="flex items-center gap-1.5 text-xs text-slate-300"
      title="How AI-source variants are picked: Grid shows every variant at once (the chosen one big, hover for a large preview, ← → to step); Chips shows one preview with original / v1 … buttons under it.">
      Variants
      <select data-testid="variant-view-select" value={view} className="variant-view-select"
        onChange={(e) => setVariantView(e.target.value as VariantView)}>
        <option value="grid">Grid</option>
        <option value="chips">Chips</option>
      </select>
    </label>
  );
}
