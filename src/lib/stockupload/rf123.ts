// rf123.ts — the stock 123RF (2026-12-25, docs/current/sor/stock-upload-123rf.md): its FTP address, the files it wants,
// what is said before anything is sent, when a run to it stops, and what is left to do on its website. Pure.

import { DEFAULT_TIMEOUT } from "./presetnorm";
import type { ExportedItem, StockFormatFlags, StockFtpPreset, StockTargetOptions } from "./types";

/** Its FTP has a folder for vectors, beside ai_image, editorial, free, pluspremium and releases (seen in the user's account, 2026-12-25). */
const RF123_DIR = "/vector";

/** 123RF says nothing about encryption, so it is asked for first; the user may allow plain FTP after a refusal. */
export const RF123_PRESET: StockFtpPreset = {
  id: "123rf", name: "123RF", template: "123rf", protocol: "ftps-explicit", host: "ftp.123rf.com", port: 21, remoteDir: RF123_DIR,
  passive: true, tlsPolicy: "strict", pinnedCertSha256: "", timeoutMs: DEFAULT_TIMEOUT,
};

/** A vector there is an EPS and a JPG of the same name; an SVG may go too. */
export const RF123_FORMATS: StockFormatFlags = { raster: true, svg: false, eps: true, zip: false };
export const RF123_OPTIONS: Readonly<Record<string, StockTargetOptions>> = {
  [RF123_PRESET.id]: { formats: RF123_FORMATS, combineTitleDescription: false },
};

/** What its FTP folder holds until the files are taken in on the website. */
export const RF123_QUOTA_BYTES = 4_000_000_000;

interface SentFile { itemId: string; targetId: string; format: string; fileName: string; estimatedBytes: number }

const isRf123 = (stock: StockFtpPreset): boolean => stock.template === "123rf";

/** "/" was the start value for a day and is not where vectors go: a saved one becomes the folder. Any other folder is the user's choice. */
export const healRf123Dir = (stock: StockFtpPreset): StockFtpPreset =>
  (isRf123(stock) && stock.remoteDir === "/" ? { ...stock, remoteDir: RF123_DIR } : stock);

/** Icons of which 123RF would not get both files it needs. */
function iconsWithoutPair(rows: readonly ExportedItem[], mine: readonly SentFile[]): number {
  const withEps = new Set(mine.filter((f) => f.format === "eps").map((f) => f.itemId));
  const withJpg = new Set(mine.filter((f) => f.format === "raster" && /\.jpe?g$/i.test(f.fileName)).map((f) => f.itemId));
  return rows.filter((row) => !withEps.has(row.id) || !withJpg.has(row.id)).length;
}

export function collectRf123Warnings(
  targets: readonly StockFtpPreset[], rows: readonly ExportedItem[], tasks: readonly SentFile[],
): string[] {
  const stock = targets.find(isRf123);
  const mine = tasks.filter((t) => t.targetId === stock?.id);
  if (stock === undefined || mine.length === 0) return [];
  const alone = iconsWithoutPair(rows, mine);
  const warns = alone === 0 ? [] : [`${alone} icon(s) go without both an EPS and a JPG — 123RF takes a vector only as EPS + JPG of the same name.`];
  if (mine.reduce((sum, t) => sum + t.estimatedBytes, 0) > RF123_QUOTA_BYTES) {
    warns.push("123RF’s FTP folder holds 4 GB: send less at once (Limit), press “Upload via FTP” on its website, then send the rest. A full folder is closed for up to 24 hours.");
  }
  if (mine.some((t) => t.format === "zip")) warns.push("123RF takes EPS, JPG and SVG files, no ZIP.");
  if (/^\/free\b/i.test(stock.remoteDir)) warns.push("Files in the 123RF folder “free” are offered free of charge — use “/vector” to sell them.");
  if (stock.remoteDir === "/") warns.push("The files go to the top of 123RF’s FTP, not into its folder “vector” — set Remote folder to “/vector” in the stock panel.");
  // Its blog, "123RF Guidelines for AI Generated Content".
  return [...warns, "123RF takes AI-generated images only in its category “Ai Generated Images” — choose it on the website for icons made with AI."];
}

/** Why no other file of this run can arrive at 123RF either; null = only this file was refused. */
export function rf123StopReason(stock: StockFtpPreset, failure: { code?: string; reason: string }): string | null {
  if (!isRf123(stock)) return null;
  if (failure.code === "no-tls" || failure.code === "cert") return `the encrypted connection to 123RF failed — press Test connection in the stock panel and choose there (${failure.reason})`;
  if (failure.code === "auth") return `123RF refused the sign-in — save your 123RF user name and website password again (${failure.reason})`;
  if (/^CWD /.test(failure.reason)) return `123RF did not open its folder “${stock.remoteDir}” — check Remote folder in the stock panel (${failure.reason})`;
  if (!/: (?:452|552)\b|quota/i.test(failure.reason)) return null;
  return `123RF’s FTP folder is full — press “Upload via FTP” on its website, wait until the files are taken in (up to 24 hours), then send the rest (${failure.reason})`;
}

/** Said after a run: files on the FTP server are not in the account yet. */
export function rf123AfterRun(stock: StockFtpPreset, arrived: number): string {
  return isRf123(stock) && arrived > 0 ? " — now press “Upload via FTP” on 123RF’s upload page, so that it takes the files in" : "";
}
