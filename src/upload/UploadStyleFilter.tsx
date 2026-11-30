// UploadStyleFilter.tsx — STYLES filter of SVG to upload (2026-11-30): which
// styles are listed — Line stroke, any registered style, several of them in one
// combined list, or all. Handles: `upload-filter-style` (+ `-menu`, `-opt-<style>`).
import MultiSelect from "../ui/MultiSelect";
import type { UploadListFilter } from "./types";

export default function UploadStyleFilter({ value, options, onFilter }: {
  value: UploadListFilter["style"];
  options: ReadonlyArray<readonly [string, string]>;
  onFilter: (patch: Partial<UploadListFilter>) => void;
}) {
  return <MultiSelect label="Styles" testid="upload-filter-style" value={value} options={options} onChange={(style) => onFilter({ style })} />;
}
