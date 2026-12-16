// recordfiles.ts — how an export record names its output files (moved out of
// discovery.ts, 2026-12-16): only a file directly inside the `export` folder
// counts, and only the five formats the Upload tab lists. Pure.
import { isRecord } from "../isrecord";
import type { ExportedFileRef } from "./types";

/** The file name an output slot records, or null when it does not point into `export/`. */
export function safeRecordedFileName(rawOut: unknown): string | null {
  if (!isRecord(rawOut) || typeof rawOut.path !== "string") return null;
  const parts = rawOut.path.replace(/\\/g, "/").split("/").filter(Boolean);
  if (parts.length === 0 || parts.some((p) => p === "." || p === "..")) return null;
  const fileName = parts[parts.length - 1];
  const parent = parts.length >= 2 ? parts[parts.length - 2].toLowerCase() : "export";
  return parent === "export" ? fileName : null;
}

/** The listed format of a file name, or null. */
export function extOfFile(name: string): ExportedFileRef["ext"] | null {
  const lower = name.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "jpg";
  if (lower.endsWith(".png")) return "png";
  if (lower.endsWith(".svg")) return "svg";
  if (lower.endsWith(".eps")) return "eps";
  return lower.endsWith(".zip") ? "zip" : null;
}
