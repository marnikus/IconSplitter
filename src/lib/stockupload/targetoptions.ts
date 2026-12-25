import { isRecord } from "../isrecord";
import { RF123_OPTIONS } from "./rf123";
import type { StockFormatFlags, StockPresetState } from "./types";

/** Each stock's saved choice; 123RF has one of its own from the start, because it needs the JPG beside the EPS. */
export function parseTargetOptions(
  raw: unknown, ids: Set<string>, parseFormats: (value: unknown) => StockFormatFlags,
): NonNullable<StockPresetState["targetOptions"]> {
  if (!isRecord(raw)) return { ...RF123_OPTIONS };
  const result: NonNullable<StockPresetState["targetOptions"]> = { ...RF123_OPTIONS };
  for (const [id, value] of Object.entries(raw)) {
    if (ids.has(id) && isRecord(value)) {
      result[id] = { formats: parseFormats(value.formats), combineTitleDescription: value.combineTitleDescription === true };
    }
  }
  return result;
}
