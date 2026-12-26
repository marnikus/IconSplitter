import { isRecord } from "../isrecord";
import { CREATIVE_OPTIONS } from "./creativemarket";
import { RF123_OPTIONS } from "./rf123";
import type { StockFormatFlags, StockPresetState } from "./types";

/** Stocks with a choice of their own from the start: 123RF needs the JPG beside the EPS, a buyer on Creative Market gets all three. */
export const OWN_OPTIONS: NonNullable<StockPresetState["targetOptions"]> = { ...RF123_OPTIONS, ...CREATIVE_OPTIONS };

/** Each stock's saved choice. */
export function parseTargetOptions(
  raw: unknown, ids: Set<string>, parseFormats: (value: unknown) => StockFormatFlags,
): NonNullable<StockPresetState["targetOptions"]> {
  const result = { ...OWN_OPTIONS };
  if (!isRecord(raw)) return result;
  for (const [id, value] of Object.entries(raw)) {
    if (ids.has(id) && isRecord(value)) {
      result[id] = { formats: parseFormats(value.formats), combineTitleDescription: value.combineTitleDescription === true };
    }
  }
  return result;
}
