// tools/bridge/library/basepicture.mjs — the base picture of a style icon whose base icon is not in the database (2026-12-30,
// docs/current/sor/library-db-icon-parts.md). Generate SVG shows it as "Base · Stroke" beside the style. When the base icon is in the
// database it is read there; else the base's own record says which picture is its main one, and that one is kept with the
// style icon, under a path the style's record does not name. The base is found by the app's own rule for a style's file
// (src/lib/svgstyles.ts): the names say which belong together, not the ids, which changed when icons were moved.
//   <base folder>/<stem>.svg.json                       the base's record
//   <base folder>/_<style>/<stem>[_v2]_<style>[_1].png  the style's picture
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const RECORD = ".svg.json";
const MAX_RECORD = 16 * 1024 * 1024;

async function recordIn(file) {
  try { return (await stat(file)).size <= MAX_RECORD ? JSON.parse(await readFile(file, "utf8")) : null; } catch { return null; }
}

/** The main picture a record names: the chosen regenerated one, else the original. */
function mainOf(record) {
  const chosen = Array.isArray(record.imageVersions) ? record.imageVersions.find((v) => v?.status === "done" && v.version === record.imagePreferred) : undefined;
  return chosen?.file ?? record.ai?.relPath ?? null;
}

/** `file`: the style's picture on the disk. Answers the path of its base's main picture as the base's record names it, or null. */
export async function basePicture(file) {
  const own = path.dirname(file), folder = path.dirname(own), end = path.basename(own), name = path.parse(file).name.replace(/(?<=\D)_\d+$/, "");
  if (!end.startsWith("_") || !name.endsWith(end)) return null;
  const drawn = name.slice(0, -end.length), stems = [drawn, drawn.replace(/_v\d+$/, "")];
  const names = new Set(await readdir(folder).catch(() => []));
  const stem = stems.find((s) => names.has(s + RECORD));
  const record = stem === undefined ? null : await recordIn(path.join(folder, stem + RECORD));
  return record === null ? null : mainOf(record);
}
