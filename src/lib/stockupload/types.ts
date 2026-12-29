// types.ts — domain vocabulary for the "Upload" (stock FTP/FTPS) tab.

import type { ExportRecord } from "../upload/export";

export type FtpProtocol =
  | "esp-batch" | "esp-https" | "getty-web" | "creative-web" | "ftps-explicit" | "sftp" | "ftps-implicit" | "ftp";
export type TlsPolicy = "strict" | "pinned" | "accept-self-signed";
export type StockTemplate = "shutterstock" | "adobe-stock" | "getty-images" | "getty-web" | "123rf" | "creative-market" | "custom";
export type UploadFormatKey = "raster" | "svg" | "eps" | "zip";

export interface StockFormatFlags {
  raster: boolean;
  svg: boolean;
  eps: boolean;
  zip: boolean;
}

export interface StockFtpPreset {
  id: string;
  name: string;
  template: StockTemplate;
  protocol: FtpProtocol;
  host: string;
  port: number;
  remoteDir: string;
  passive: boolean;
  tlsPolicy: TlsPolicy;
  pinnedCertSha256: string;
  timeoutMs: number;
}

export interface StockTargetOptions {
  formats: StockFormatFlags;
  combineTitleDescription: boolean;
}

export interface StockPresetState {
  v: 1 | 2 | 3;
  presets: StockFtpPreset[];
  activePresetId: string;
  checkedTargets: string[];
  targetOptions?: Record<string, StockTargetOptions>;
  formats: StockFormatFlags;
}

export interface ExportedFileRef {
  relPath: string;
  fileName: string;
  bytes: number;
  mtime: number;
  ext: "jpg" | "png" | "svg" | "eps" | "zip";
}

export interface ExportedFiles {
  raster: ExportedFileRef | null;
  svg: ExportedFileRef | null;
  eps: ExportedFileRef | null;
  zip: ExportedFileRef | null;
}

export interface ExportedItem {
  id: string;
  /** The exported upload stem on disk (sent to stock websites). */
  stem: string;
  /** The app's original working stem (preserved unchanged across upload renames). */
  workName?: string;
  exportDir: string;
  recordPath: string;
  record: ExportRecord;
  files: ExportedFiles;
  missingRecorded: string[];
  /**
   * The source item's pair file under the scanned folder (its approval lives
   * there), or null when it is not under this folder — e.g. an export folder
   * picked on its own. Absent when the scan did not look (2026-11-06).
   */
  source?: { id: string; metaPath: string } | null;
  /**
   * A SHEET package only (2026-12-08): the styles of the icons on it, from the sheet.json beside its export folder
   * (lib/stockupload/itemstyle.ts). Absent = not a sheet, or its sheet.json was not found (styles unknown).
   */
  sheetStyles?: string[];
  /** A SHEET package only (2026-12-27): how many icons it shows, from the same file. Absent = not a sheet, or not known. */
  sheetIcons?: number;
  /** When its source SVG was created (2026-12-29, the svg-created rule, from the pair file the scan read). Absent = not known (a sheet, no pair file found). */
  createdAt?: number;
  /** A sheet that shows deleted icons (deletedgate.ts, 2026-12-26): their names. It goes to no stock. Absent = it shows none. */
  deletedIcons?: readonly string[];
  /** Its files are older than the approved drawing in the database (oldfiles.ts, 2026-12-26). A warning only. */
  olderThanDrawing?: true;
  /** Its icon was declined, or the approval taken back, after its files were made; a sheet: one of its icons (2026-12-26, oldfiles.ts). It goes to no stock. */
  iconDeclined?: true;
  /** With `iconDeclined`, a sheet: the declined icons on it (2026-12-28). `waits`: another one has to be put in the empty cell first. */
  declinedOnSheet?: { icons: readonly string[]; waits: boolean };
}

export type StockUploadOutcome = "uploaded" | "partial" | "failed" | "interrupted";

export interface StockSiteStatus {
  status: StockUploadOutcome;
  formats: UploadFormatKey[];
  uploadedAt: string;
  error: string | null;
}

export type StockHistoryMap = Record<string, Record<string, StockSiteStatus>>;
