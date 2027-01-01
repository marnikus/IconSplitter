// tools/bridge/library/sheetmarks.mjs — what a sheet looked like when its finished files were made, as one short mark
// (2027-01-01, docs/current/sor/library-save-to-db.md). The app's own key of a sheet (src/lib/svgBuilder/sheetstate.ts) names
// each icon's file time: an icon saved again with the same drawing, or known by another id since (aliases.mjs), made 96 sheets
// say "Changed" though nothing in them was. This mark says look, icons, words, file name and how the files are made; whether the DRAWINGS are
// the ones of today is what the links say (filelinks.mjs). The app makes the same mark of the sheet as it is now
// (`sheetMarkOf`, the same file): both must stay alike, tests/bridge_library_saved_packages.test.ts compares them.

const isMap = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** JSON with sorted keys. */
function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (!isMap(value)) return JSON.stringify(value);
  return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`;
}

/** Its length and FNV-1a hash. */
function sigOf(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return `${text.length}:${h.toString(16)}`;
}

/** The look, its icons named as the database names them today. */
function configOf(config, iconOf) {
  if (!isMap(config) || !isMap(config.banner)) return config ?? null;
  const banner = { ...config.banner };
  if (typeof banner.heroIconId === "string") banner.heroIconId = iconOf(banner.heroIconId);
  if (isMap(banner.captionTexts)) banner.captionTexts = Object.fromEntries(Object.entries(banner.captionTexts).map(([id, v]) => [iconOf(id), v]));
  return { ...config, banner };
}

/** In SQL: what of a record's settings shapes a sheet's SVG and EPS, as one JSON list (`formatsKey` of sheetstate.ts). */
const FORMATS = ["epsConverter", "optimizeSvg", "cleanExport", "expandStrokes", "expandText", "rescaleArtboard", "rescaleMegapixels", "rescaleStrokes"];
export const SHEET_FORMATS = `json_extract(record_json, ${FORMATS.map((f) => `'$.settings.effective.${f}'`).join(", ")})`;

function formatsOf(text) {
  const [eps, svgo, clean, strokes, words, rescale, pixels, lines] = JSON.parse(text ?? "[]");
  return [eps, svgo, clean, strokes, words, rescale === true ? [pixels, lines] : false].map((v) => v ?? null);
}

function parsed(text) {
  try { return JSON.parse(text ?? "null"); } catch { return null; }
}

/** `text`: a package's sheet.json; `formats`: its SHEET_FORMATS. null = it has no sheet that can be read. */
export function sheetMark(text, formats, iconOf) {
  const sheet = parsed(text);
  if (!isMap(sheet) || !Array.isArray(sheet.icons)) return null;
  const icons = sheet.icons.map((i) => (typeof i?.id === "string" ? iconOf(i.id) : null));
  return sigOf(stable([configOf(sheet.config, iconOf), icons, sheet.metadata ?? null, sheet.uploadName ?? null, formatsOf(formats)]));
}
