// creativeprices.ts — what a product costs on Creative Market, by its number of icons (user, 2026-12-30: "set up the price
// for each batch so I can set for 6 icon batch a different price than for the 12 icons sheet"). One price for all, and rows
// "from so many icons on"; a sheet gets the last row it reaches. Pure.

import { iconCountText } from "../iconcount";
import { isRecord } from "../isrecord";

export interface CreativePrices { personal: number; commercial: number; extended: number }
/** These prices count from so many icons on. */
export interface PriceRow extends CreativePrices { from: number }
/** The prices themselves are for a sheet that reaches no row. */
export interface PriceList extends CreativePrices { priceRows: readonly PriceRow[] }

export const CREATIVE_MOST_DOLLARS = 9999;
/** The most icons a row, or the smallest sheet of ⏱ Auto upload, may name. */
export const MOST_ICONS = 999;
const MOST_ROWS = 20, USUAL = [6, 12, 18, 24, 30];

export const isPrice = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= CREATIVE_MOST_DOLLARS;
export const isFrom = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 2 && n <= MOST_ICONS;

/** The rows by their number, each number once: the first one of it counts. */
export function inOrder(rows: readonly PriceRow[]): PriceRow[] {
  return rows.filter((row, k) => rows.findIndex((other) => other.from === row.from) === k).sort((a, b) => a.from - b.from);
}

function rowOf(raw: unknown): PriceRow[] {
  if (!isRecord(raw)) return [];
  const { from, personal, commercial, extended } = raw;
  return isFrom(from) && isPrice(personal) && isPrice(commercial) && isPrice(extended) ? [{ from, personal, commercial, extended }] : [];
}

/** Saved rows, checked (RULE 13): a damaged one is left out, not the others. */
export const priceRowsOf = (raw: unknown): PriceRow[] => (Array.isArray(raw) ? inOrder(raw.flatMap(rowOf)).slice(0, MOST_ROWS) : []);

/** The row a sheet of so many icons reaches; null = none, or its number is not known. */
const rowFor = ({ priceRows }: PriceList, icons: number | null): PriceRow | null => inOrder(priceRows).filter((row) => icons !== null && row.from <= icons).pop() ?? null;

export function pricesFor(list: PriceList, icons: number | null): CreativePrices {
  const { personal, commercial, extended } = rowFor(list, icons) ?? list;
  return { personal, commercial, extended };
}

/** By the names of the page's fields. */
export const siteNames = ({ personal, commercial, extended }: CreativePrices): Record<string, number> => ({ Personal: personal, Commercial: commercial, "Extended Commercial": extended });

/** The row "+ Another price" adds: the next usual size, with the prices of the row before it; null = no more can be added. */
export function nextPriceRow(list: PriceList): PriceRow | null {
  const last = inOrder(list.priceRows).pop(), above = last?.from ?? 0;
  const from = USUAL.find((n) => n > above) ?? above + 6;
  return isFrom(from) && list.priceRows.length < MOST_ROWS ? { ...pricesFor(list, last?.from ?? null), from } : null;
}

export interface PriceGroup { products: number; /** "6 to 9 icons". */ icons: string; prices: CreativePrices }

function iconsWords(counts: ReadonlyArray<number | null>): string {
  const known = counts.filter((n) => n !== null).sort((a, b) => a - b), least = known[0], most = known[known.length - 1];
  if (known.length === 0) return "a number of icons not known";
  return `${least === most ? iconCountText(least) : `${least} to ${iconCountText(most)}`}${known.length < counts.length ? " or a number not known" : ""}`;
}

/** The products of an upload by what they cost, the smallest sheets first. `counts` = the icons of each. */
export function priceGroups(list: PriceList, counts: ReadonlyArray<number | null>): PriceGroup[] {
  const rows = [null, ...inOrder(list.priceRows)];
  return rows.flatMap((row) => {
    const mine = counts.filter((n) => (rowFor(list, n)?.from ?? null) === (row?.from ?? null));
    return mine.length === 0 ? [] : [{ products: mine.length, icons: iconsWords(mine), prices: pricesFor(list, row?.from ?? null) }];
  });
}

export const pricesText = (prices: CreativePrices): string => Object.entries(siteNames(prices)).map(([name, dollars]) => `${name} $${dollars}`).join(", ");
