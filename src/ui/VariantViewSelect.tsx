// VariantViewSelect.tsx — the "Variants" drop list (2026-12-03; in the Generate SVG
// pinned toolbar right of ZOOM since the same day, user): the
// AI-source variant grid or the earlier preview with version chips, for every
// tab that picks AI-source variants (ui/variantview).

import { setVariantView, useVariantView, type VariantView } from "./variantview";

export default function VariantViewSelect() {
  const view = useVariantView();
  return (
    <label className="variant-view"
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
