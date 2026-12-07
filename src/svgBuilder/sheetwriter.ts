// sheetwriter.ts — writes an artboard sheet into the scanned root (2026-11-14):
//   <variant>/metadata.json + preview.png   when its metadata is generated
//   <variant>/export/<stem>.svg|.jpg|.eps|.png + export.json   on export
// (`<variant>` = sheetfolders.ts `artboardFolder`). Each file is written whole.
// Every JSON file the builder reads back remembers its fingerprint (2026-11-22,
// filesigstore.ts), so a later change made outside the app is recognised.
import { ensureDirPath, listChildNames, writeFileOverwrite, type DirHandleLike } from "../lib/fs";
import { writeRefusal } from "../lib/upload/stemfit";
import type { SheetMetadata } from "../lib/svgBuilder/types";
import { rememberSig } from "./filesigstore";
import { jsonText } from "./sheetfiles";
import type { SheetFile } from "./sheetpackage";

export interface SheetMetaFile {
  metadata: SheetMetadata;
  artboardTitle: string;
  prompt: string;
  model: string;
  /** The exact image sent (data URL). */
  preview: string;
  at: string;
}

function bytesOfDataUrl(url: string): Uint8Array {
  const comma = url.indexOf(",");
  const binary = atob(comma < 0 ? "" : url.slice(comma + 1));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

const blob = (bytes: Uint8Array | string, type: string) => new Blob([bytes as BlobPart], { type });

/** One JSON file, whole, with its fingerprint remembered. */
async function writeJson(dir: DirHandleLike, folder: string, name: string, json: Record<string, unknown>): Promise<void> {
  const text = jsonText(json);
  await writeFileOverwrite(dir, name, blob(text, "application/json"));
  rememberSig(`${folder}/${name}`, text);
}

/** metadata.json (Title, Description, Tags, Title-Artboard, the prompt and model) and preview.png beside it. */
export async function writeSheetMetadata(root: DirHandleLike, folder: string, file: SheetMetaFile): Promise<void> {
  const dir = await ensureDirPath(root, folder);
  await writeJson(dir, folder, "metadata.json", {
    v: 1, at: file.at, state: file.metadata.state, title: file.metadata.title, description: file.metadata.description,
    tags: file.metadata.tags, artboardTitle: file.artboardTitle, validation: file.metadata.validation, prompt: file.prompt, model: file.model,
  });
  await writeFileOverwrite(dir, "preview.png", blob(bytesOfDataUrl(file.preview), "image/png"));
}

/** A new artboard's folder (2026-11-16): made at once with a metadata.json stub (no preview yet); an existing file is kept. */
export async function writeArtboardSeed(root: DirHandleLike, folder: string, json: Record<string, unknown>): Promise<void> {
  const dir = await ensureDirPath(root, folder);
  try { await dir.getFileHandle("metadata.json"); return; } catch { /* not there yet */ }
  await writeJson(dir, folder, "metadata.json", json);
}

/** The template's blueprint (2026-11-16): `<template folder>/template.json`, the sheet preset. */
export async function writeTemplateBlueprint(root: DirHandleLike, folder: string, json: Record<string, unknown>): Promise<void> {
  await writeJson(await ensureDirPath(root, folder), folder, "template.json", json);
}

export interface PreparedExportDir {
  dir: DirHandleLike;
  existing: string[];
}

/** Resolves `<variant>/export/` and snapshots existing filenames ahead of time. */
export async function prepareSheetExportDir(root: DirHandleLike, folder: string): Promise<PreparedExportDir> {
  const dir = await ensureDirPath(root, `${folder}/export`);
  return { dir, existing: await listChildNames(dir) };
}

/**
 * One file of the package. A refused write is explained (lib/upload/stemfit.ts, 2026-12-08): the browser answers a
 * path past Windows' limit with "A requested file or directory could not be found", which names no reason.
 */
async function writePackageFile(dir: DirHandleLike, f: SheetFile, type: string): Promise<void> {
  try {
    await writeFileOverwrite(dir, f.name, blob(f.bytes, type));
  } catch (error) {
    throw await writeRefusal(dir, error, f.name);
  }
}

/** Writes sibling artifacts concurrently into a prepared export dir and commits export.json last (RULE 23). */
export async function writeSheetExportPrepared(prepared: PreparedExportDir, files: readonly SheetFile[]): Promise<void> {
  const { dir, existing } = prepared;
  const kept = new Set(files.map((f) => f.name));
  const artifacts = files.filter((f) => f.name !== "export.json");
  const commit = files.find((f) => f.name === "export.json");
  await Promise.all(artifacts.map((f) => writePackageFile(dir, f, "application/octet-stream")));
  if (commit !== undefined) await writePackageFile(dir, commit, "application/json");
  const stale = existing.filter((n) => !kept.has(n) && /\.(?:svg|png|jpe?g|eps|zip)$/i.test(n));
  await Promise.all(stale.map((n) => dir.removeEntry?.(n).catch(() => undefined)));
}

/** The export package into `<variant>/export/`. Writes sibling artifacts concurrently and commits export.json last (RULE 23). */
export async function writeSheetExport(root: DirHandleLike, folder: string, files: readonly SheetFile[]): Promise<void> {
  const dir = await ensureDirPath(root, `${folder}/export`);
  const kept = new Set(files.map((f) => f.name));
  const artifacts = files.filter((f) => f.name !== "export.json");
  const commit = files.find((f) => f.name === "export.json");
  const [, existing] = await Promise.all([
    Promise.all(artifacts.map((f) => writePackageFile(dir, f, "application/octet-stream"))),
    listChildNames(dir),
  ]);
  if (commit !== undefined) await writePackageFile(dir, commit, "application/json");
  const stale = existing.filter((n) => !kept.has(n) && /\.(?:svg|png|jpe?g|eps|zip)$/i.test(n));
  await Promise.all(stale.map((n) => dir.removeEntry?.(n).catch(() => undefined)));
}
