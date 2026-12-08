// upload_rename_speed.test.ts — ✎ Rename for upload must not take minutes
// (2026-12-08, user, 998 icons: "it should never take so long — reduce the time
// spent by at least 90%"). The cost is measured on a metered folder
// (helpers/meterdir.ts): one package = SVG + a 2 MB JPEG + EPS + export.json.
//
// BEFORE (measured on the old code with this same test, 2026-12-08): every
// artifact was read, written to `_rename_stage.<ext>`, read back, written again
// under the new name, read back, and the old file removed; export.json went
// through a stage file too. One package cost 201 units: 8 writes, 6.3 MB read
// and 4.2 MB written through the page.
import { describe, expect, it } from "vitest";
import { newExportRecord, parseExportRecord, serializeExportRecord, type ExportRecord } from "../src/lib/upload/export";
import { DEFAULT_UPLOAD_SETTINGS, settingsFingerprint } from "../src/lib/upload/settings";
import { renameExportPackage } from "../src/upload/renameexport";
import { BinFile } from "./helpers/binfakefs";
import type { FakeFile } from "./helpers/fakefs";
import { diskCost, MeterDir, newMeter, type DiskMeter } from "./helpers/meterdir";

const DIR = "cafe/coffee";
const WORK = "coffee";
const NEXT = "Hot_morning_coffee_cup_icon";
const JPEG = new Uint8Array(2 * 1024 * 1024).fill(7);
const EPS = "%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 10 10\n%%EOF\n";
/** The old code's cost for this package (see the header) — the 90 % target is measured against it. */
const BEFORE = { cost: 201, writes: 8 };

function record(stem: string): ExportRecord {
  const r = newExportRecord({
    pair: { id: "pair_coffee", base: "coffee", suffix: "", dir: DIR },
    source: { svgPath: `${DIR}/coffee_AI.svg`, version: 1, approval: "approved", fingerprint: "sha256:x" },
    settings: { defaults: { ...DEFAULT_UPLOAD_SETTINGS }, overrides: {}, effective: { ...DEFAULT_UPLOAD_SETTINGS }, fingerprint: settingsFingerprint({ ...DEFAULT_UPLOAD_SETTINGS }) },
    svgo: { enabled: true, version: "", config: "", beforeBytes: 0, afterBytes: 0, beforeHash: "", afterHash: "" }, epsEnabled: true,
  });
  const out = (ext: string, bytes: number) => ({ path: `${DIR}/export/${stem}.${ext}`, bytes, hash: "sha256:x" });
  r.outputs = { svg: out("svg", 6), jpg: out("jpg", JPEG.length), eps: out("eps", EPS.length) };
  r.stage = "committed";
  r.status = "processed";
  r.timestamps.committedAt = "2026-12-01T00:00:00.000Z";
  return r;
}

async function pack(movable = true): Promise<{ root: MeterDir; exp: MeterDir; meter: DiskMeter }> {
  const meter = newMeter();
  const root = new MeterDir("root", meter, movable);
  let node: MeterDir = root;
  for (const part of `${DIR}/export`.split("/")) node = await node.getDirectoryHandle(part, { create: true }) as MeterDir;
  node.children.set(`${WORK}.svg`, new BinFile(`${WORK}.svg`, "<svg/>"));
  node.children.set(`${WORK}.jpg`, new BinFile(`${WORK}.jpg`, JPEG));
  node.children.set(`${WORK}.eps`, new BinFile(`${WORK}.eps`, EPS));
  node.children.set("export.json", new BinFile("export.json", serializeExportRecord(record(WORK))));
  Object.assign(meter, newMeter());
  return { root, exp: node, meter };
}

const names = (dir: MeterDir) => [...dir.children.keys()].sort();
const saved = (dir: MeterDir) => parseExportRecord(JSON.parse((dir.children.get("export.json") as FakeFile).text)) as ExportRecord;

describe("renaming one exported package", () => {
  it("renames the files in place: nothing is read into the page and written back, and the cost is under 10 % of before", async () => {
    const { root, exp, meter } = await pack();
    const res = await renameExportPackage({ root, exportDir: `${DIR}/export`, workName: WORK, nextUploadName: NEXT });
    expect(res.ok && res.diskRenamed).toBe(true);
    expect(names(exp)).toEqual([`${NEXT}.eps`, `${NEXT}.jpg`, `${NEXT}.svg`, "export.json"]); // no stage file, no old name
    expect(saved(exp).uploadName).toBe(NEXT);
    expect(saved(exp).outputs.jpg?.path).toBe(`${DIR}/export/${NEXT}.jpg`);
    expect((exp.children.get(`${NEXT}.jpg`) as BinFile).bytes === JPEG).toBe(true); // the very same bytes: moved, not copied
    expect(meter.writes).toBeLessThan(BEFORE.writes);
    expect(meter.moves).toBe(3);
    expect(meter.writes).toBe(1); // export.json only (was 8)
    expect(meter.bytesWritten).toBeLessThan(8192); // the 2 MB JPEG is never rewritten (was 4.2 MB written, 6.3 MB read)
    expect(diskCost(meter)).toBeLessThanOrEqual(BEFORE.cost * 0.1);
  });

  it("a browser without in-place rename still renames — one verified copy per file, no stage copy", async () => {
    const { root, exp, meter } = await pack(false);
    const res = await renameExportPackage({ root, exportDir: `${DIR}/export`, workName: WORK, nextUploadName: NEXT });
    expect(res.ok && res.diskRenamed).toBe(true);
    expect(names(exp)).toEqual([`${NEXT}.eps`, `${NEXT}.jpg`, `${NEXT}.svg`, "export.json"]);
    expect([...(exp.children.get(`${NEXT}.jpg`) as BinFile).bytes.slice(0, 4)]).toEqual([7, 7, 7, 7]);
    expect(meter.writes).toBe(4); // three files + export.json (was 8)
  });

  it("a rename interrupted after the files moved is finished by running it again", async () => {
    const { root, exp } = await pack();
    for (const ext of ["svg", "jpg", "eps"]) { // the files already carry the new name; export.json still the old
      const f = exp.children.get(`${WORK}.${ext}`) as BinFile;
      exp.children.delete(`${WORK}.${ext}`);
      f.name = `${NEXT}.${ext}`;
      exp.children.set(f.name, f);
    }
    const res = await renameExportPackage({ root, exportDir: `${DIR}/export`, workName: WORK, nextUploadName: NEXT });
    expect(res.ok).toBe(true);
    expect(saved(exp).uploadName).toBe(NEXT);
    expect(saved(exp).outputs.svg?.path).toBe(`${DIR}/export/${NEXT}.svg`);
    expect(names(exp)).toEqual([`${NEXT}.eps`, `${NEXT}.jpg`, `${NEXT}.svg`, "export.json"]);
  });

  it("a package already under that name costs a look, not a write", async () => {
    const { root, meter } = await pack();
    await renameExportPackage({ root, exportDir: `${DIR}/export`, workName: WORK, nextUploadName: NEXT });
    Object.assign(meter, newMeter());
    const again = await renameExportPackage({ root, exportDir: `${DIR}/export`, workName: WORK, nextUploadName: NEXT });
    expect(again.ok && again.alreadyNamed).toBe(true);
    expect(meter.writes).toBe(0);
    expect(meter.moves).toBe(0);
  });
});
