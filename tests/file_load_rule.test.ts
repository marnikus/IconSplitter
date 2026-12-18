// @vitest-environment node
// file_load_rule.test.ts — the guard of RULE 28 (2026-12-15): "never read more
// than one file from a folder without a progress bar". Every SVG builder source
// file that reads files or lists folders inside a loop must be named here with
// HOW the user sees that work. A new file with such a read fails this test until
// its progress is wired (lib/fileload, a busy text, or a job bar) and written
// down — and a file that no longer reads must leave the list.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const READS = /\.getFile\(|readSvg\(|readSheetFile\(|readTextAt\(|cachedJson\(|\.entries\(\)|readJsonAt\(/;
const MANY = /for await|Promise\.all\(|for \(const|\.map\(/;

/** file → how its multi-file work is shown. */
const SHOWN: Record<string, string> = {
  "actions/artboardmeta.ts": "busy text “Preparing the exact requests…” → the builder's activity bar; the requests themselves: the metadata job bar",
  "actions/artboardrename.ts": "one artboard's metadata per item of the Rename-for-upload job bar (ui/UploadRenameProgress)",
  "actions/libraryimport.ts": "FileLoad “Importing approved icons into the database · N of M”",
  "actions/register.ts": "FileLoad “Reading template and artboard folders · N of M”",
  "actions/sheetsync.ts": "FileLoad “Checking the sheets' JSON files · N of M”; the trash clean-up: FileLoad",
  "actions/templatefolder.ts": "lists ONE folder's names for a free name — a single listing, not a multi-file read",
  "discovery.ts": "the scan's busy text, counted per phase (countedLabel) → the builder's activity bar",
  "iconmapstore.ts": "FileLoad “Updating icon-map.json” opened by scan.ts",
  "indexer/indexstore.ts": "read inside the scan: its tick feeds the scan's counted busy text",
  "indexer/runIndexing.ts": "the indexing control in the builder header (its own live progress, cancellable)",
  "librarysource.ts": "no folder is read: SVG code comes from the database, one request per burst — its callers show it (useLoadSvgTexts FileLoad; the load itself: busy text “Loading the library from the database…”)",
  "repository.ts": "one file per call; its callers batch: useLoadSvgTexts (FileLoad), the export job bar, the scan",
  "scancache.ts": "one file per call, inside the scan's counted phases",
  "sheetmove.ts": "FileLoad “Moving sheet folders · N of M” opened by actions/sheetlists.ts",
  "trashpurge.ts": "FileLoad “Cleaning the sheets' trash” opened by actions/sheetsync.ts",
  "usagestore.ts": "read inside the scan: its tick feeds the scan's counted busy text",
  "useLoadSvgTexts.ts": "FileLoad “Loading icons for the previews · N of M”",
};

function sources(dir: string, base = ""): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    const rel = base === "" ? name : `${base}/${name}`;
    if (statSync(path).isDirectory()) return sources(path, rel);
    return /\.tsx?$/.test(name) ? [rel] : [];
  });
}

describe("RULE 28 — no silent multi-file read in the SVG builder", () => {
  const ROOT = "src/svgBuilder";
  const reading = sources(ROOT).filter((rel) => {
    const text = readFileSync(join(ROOT, rel), "utf8");
    return READS.test(text) && MANY.test(text);
  }).sort();

  it("every file that reads in a loop says how the user sees it", () => {
    expect(reading.filter((rel) => SHOWN[rel] === undefined)).toEqual([]);
  });

  it("the list names no file that stopped reading", () => {
    expect(Object.keys(SHOWN).filter((rel) => !reading.includes(rel))).toEqual([]);
  });

  it("the builder's busy text and its loads reach the top bar", () => {
    expect(readFileSync("src/svgBuilder/SvgBuilderPanel.tsx", "utf8")).toContain('useBusyActivity("builder"');
    for (const rel of ["actions/register.ts", "actions/sheetsync.ts", "useLoadSvgTexts.ts", "scan.ts", "actions/sheetlists.ts"]) {
      expect(readFileSync(join(ROOT, rel), "utf8"), rel).toContain("beginFileLoad(");
    }
  });
});
