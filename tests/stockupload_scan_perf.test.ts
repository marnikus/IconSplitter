// @vitest-environment node
// stockupload_scan_perf.test.ts — the Upload tab's FIRST scan (2026-12-16, user,
// on a reloaded page stuck at "Scanning export/ folders… 0 items": "right after
// the reloaded page it takes a lot to prepare the first render… tests of 3k+
// assets, less than 3 sec").
// Before this date the scan (lib/stockupload/discovery.ts) asked the size and
// date of EVERY file under the folder (12 of the 16 files of an icon are never
// listed here), then read each package's export.json strictly one after
// another, each one found again from the root folder by folder. Measured on
// the slow-drive fake below, 150 packages: 4 203 operations, ~900 of them one
// at a time. Now only export/ files and pair files are asked, and the records
// are read through the walk's own handles, 24 at a time.
import { describe, expect, it } from "vitest";
import { serializePairMeta } from "../src/lib/pairmeta";
import { discoverExportedItems } from "../src/lib/stockupload/discovery";
import { newExportRecord, serializeExportRecord } from "../src/lib/upload/export";
import { DEFAULT_UPLOAD_SETTINGS } from "../src/lib/upload/settings";
import { clearPairCache } from "../src/selection/paircache";
import { sourcePairsOf } from "../src/stockupload/sourcepairs";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { pairFile } from "./helpers/pairfile";
import { meter, perOpMs, slow, timed } from "./helpers/slowfs";
import { svgVersion } from "./helpers/svgpair";

function recordText(pair: { id: string; base: string; suffix: string }, dir: string, stem: string): string {
  const rec = newExportRecord({
    pair: { id: pair.id, base: pair.base, suffix: pair.suffix, dir },
    source: { svgPath: `${dir}/${stem}_AI.svg`, version: 1, approval: "approved", fingerprint: "10:100" },
    settings: { defaults: DEFAULT_UPLOAD_SETTINGS, overrides: {}, effective: DEFAULT_UPLOAD_SETTINGS, fingerprint: "abc" },
    svgo: { enabled: true, version: "3", config: "default", beforeBytes: 100, afterBytes: 80, beforeHash: "0", afterHash: "1" },
    epsEnabled: true, now: "2026-10-27T10:00:00.000Z",
  });
  rec.stage = "committed";
  rec.status = "processed";
  rec.timestamps.committedAt = "2026-10-27T10:01:00.000Z";
  rec.outputs = {
    svg: { path: `${dir}/export/${stem}.svg`, bytes: 24, hash: "sha256:1" },
    jpg: { path: `${dir}/export/${stem}.jpg`, bytes: 32, hash: "sha256:2" },
    eps: { path: `${dir}/export/${stem}.eps`, bytes: 40, hash: "sha256:3" },
  };
  return serializeExportRecord(rec);
}

/** `n` exported icons shaped like the user's library: 12 working files per icon, and export/ with its record and three outputs. */
function library(n: number): FakeDir {
  const root = new FakeDir("lib"), out = new FakeDir("_split_output"), day = new FakeDir("day");
  root.children.set("_split_output", out);
  out.children.set("day", day);
  const put = (d: FakeDir, name: string, text = "x") => d.children.set(name, new FakeFile(name, text.length, 3000, text));
  for (let i = 0; i < n; i += 1) {
    const stem = `icon${i}`, rel = `_split_output/day/${stem}`, d = new FakeDir(stem), exp = new FakeDir("export");
    day.children.set(stem, d);
    put(d, `${stem}.png`);
    put(d, `${stem}_AI.png`);
    for (let k = 0; k < 6; k += 1) put(d, `${stem}_AI_style_${k}.png`);
    put(d, `${stem}_AI.svg`, "<svg/>");
    const pair = pairFile(rel, `${stem}_AI.png`, { versions: [svgVersion(`${rel}/${stem}_AI.svg`, { version: 1, review: "approved" })] });
    put(d, `${stem}_AI.svg.json`, serializePairMeta(pair));
    put(d, `${stem}_AI.svg.index.json`, "{}");
    d.children.set("export", exp);
    put(exp, "export.json", recordText(pair, rel, stem));
    put(exp, `${stem}.svg`, "<svg viewBox='0 0 10 10'/>");
    put(exp, `${stem}.jpg`, "jpeg-bytes");
    put(exp, `${stem}.eps`, "%!PS-Adobe-3.0 EPSF-3.0");
  }
  return root;
}

describe("the Upload tab's first scan", () => {
  it("3 000 exported packages are found in under 3 seconds", { timeout: 120_000 }, async () => {
    clearPairCache();
    const root = library(3000);
    const { value, ms } = await timed(() => discoverExportedItems(root, { sourcePairs: sourcePairsOf }));
    expect(value.items).toHaveLength(3000);
    expect(value.items[0].files.raster?.bytes).toBeGreaterThan(0);
    expect(value.items[0].source).not.toBeNull();
    expect(ms).toBeLessThan(3000);
  });

  it("on a slow drive: under half the old operations, records read in parallel, each once", { timeout: 120_000 }, async () => {
    clearPairCache();
    const PACKAGES = 150;
    const OLD_OPS = 4203; // measured on the commit before, this fixture
    const m = meter();
    const root = slow(library(PACKAGES), m, ["export.json"]);
    const { value, ms } = await timed(() => discoverExportedItems(root, { sourcePairs: sourcePairsOf }));
    expect(value.items).toHaveLength(PACKAGES);
    expect(m.reads["export.json"]).toBe(PACKAGES);
    expect(m.ops).toBeLessThanOrEqual(OLD_OPS * 0.5);
    // the old scan read the records one after another, each found again from the root (5 lookups + the open):
    // that alone took PACKAGES × 6 operations in a row. The whole new scan must take a fraction of it.
    const oneAtATime = PACKAGES * 6 * (await perOpMs());
    expect(ms).toBeLessThan(oneAtATime * 0.35);
  });
});
