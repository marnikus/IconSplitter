// @vitest-environment happy-dom
// Finished files that lost parts of the drawing (2026-12-26, user: "it displays well but has mistakes after export").
// The reader is fixed; the 16 packages it had already made look finished: same drawing, same settings. So an export did
// nothing, no row was stale, and a stock would have got them.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DAMAGED_DRAWINGS, losesParts } from "../src/lib/upload/damagedexports";
import { planStages, type ExportRecord, type PlanInput } from "../src/lib/upload/export";
import { DEFAULT_UPLOAD_SETTINGS, settingsFingerprint } from "../src/lib/upload/settings";
import { BUILTIN_WRITER } from "../src/lib/upload/epsconv/builtin";
import { buildStockUploadPlan } from "../src/lib/stockupload/plan";
import { DEFAULT_STOCK_STATE } from "../src/lib/stockupload/presets";
import { RF123_FORMATS, RF123_PRESET } from "../src/lib/stockupload/rf123";
import type { ExportedItem } from "../src/lib/stockupload/types";
import { DamagedFilesNote } from "../src/stockupload/FileStateNotes";
import MissingFilesNote from "../src/stockupload/MissingFilesNote";
import { planFactory, stockPool } from "../src/stockupload/factorydraw";
import { ALL_STOCK_FILTER } from "../src/stockupload/rowlist";
import { uploadDbState } from "../src/upload/dbstate";
import { staleOf } from "../src/upload/rowmodel";
import { EMPTY_META, type UploadRow } from "../src/upload/types";
import type { UploadRowSource } from "../src/upload/discovery";
import { badgesOn, packages } from "./helpers/factoryitems";

const OLD = "2026-12-25T19:08:47.907Z", NEW = "2026-12-26T15:00:00.000Z";
const HAND = `sha256:12d92c9b8a45f625${"0".repeat(48)}`, OTHER = `sha256:${"a".repeat(64)}`;
const FP = settingsFingerprint(DEFAULT_UPLOAD_SETTINGS);
const PATH = "a/hand_v4.svg";

const recordOf = (fingerprint: string, committedAt: string | null): ExportRecord => ({
  source: { svgPath: PATH, version: 4, approval: "approved", fingerprint }, settings: { fingerprint: FP },
  tools: { svgo: { enabled: true }, eps: { enabled: true, writer: BUILTIN_WRITER } }, metadata: null, status: "processed", error: null,
  outputs: { svg: {}, jpg: {}, eps: {} }, timestamps: { preparedAt: OLD, committedAt },
} as unknown as ExportRecord);

describe("a damaged package", () => {
  it("is known by its drawing and the time it was made", () => {
    expect([recordOf(HAND, OLD), recordOf(HAND, null), recordOf(HAND, NEW), recordOf(OTHER, OLD)].map(losesParts)).toEqual([true, true, false, false]);
    expect(losesParts(null)).toBe(false);
    expect(losesParts({} as ExportRecord)).toBe(false); // a record that says nothing
    expect(DAMAGED_DRAWINGS.size).toBe(16);
  });

  it("is made again by an export, though drawing and settings are the same", () => {
    const input: PlanInput = {
      sourceHash: HAND, settingsFp: FP, metadataFp: "", hasMetadata: false, optimize: true, includeEps: true, epsConverter: "builtin",
      outputs: { svg: true, jpg: true, eps: true }, metadataOutputs: { svg: true, jpg: true, eps: true },
    };
    expect(planStages(recordOf(HAND, OLD), input).rebuild).toEqual({ svg: true, jpg: true, eps: true });
    expect(planStages(recordOf(HAND, NEW), input).stages).toEqual([]); // once is enough
    expect(planStages(recordOf(OTHER, OLD), { ...input, sourceHash: OTHER }).stages).toEqual([]);
  });

  it("is Stale in SVG to upload", () => {
    const source = { id: "p", svgPath: PATH, version: 4 } as UploadRowSource;
    const stale = (hash: string, at: string) => staleOf({ record: recordOf(hash, at), source, effective: DEFAULT_UPLOAD_SETTINGS, meta: EMPTY_META, sourceHash: hash });
    expect([stale(HAND, OLD), stale(HAND, NEW), stale(OTHER, OLD)]).toEqual([true, false, false]);
  });

  it("is not called \"In DB\", so 🗄 Save to DB makes it again too", () => {
    const row = { source: { id: "p", svgName: "hand_v4.svg", svgPath: PATH, version: 4 }, sourceHash: HAND, meta: EMPTY_META, record: null } as unknown as UploadRow;
    const state = (at: string) => uploadDbState({ row, settings: DEFAULT_UPLOAD_SETTINGS, uploadName: null, saved: { at, name: null, eps: true, source: { svgPath: PATH, version: 4, fingerprint: HAND }, settings: FP, metadata: null, sheetState: null } });
    expect([state(OLD), state(NEW)]).toEqual(["changed", "in"]);
  });
});

describe("no stock gets it", () => {
  const made = (item: ExportedItem, at: string): ExportedItem => ({ ...item, record: { ...item.record, source: { ...item.record.source, fingerprint: HAND }, timestamps: { preparedAt: at, committedAt: at } } });
  const [good, old, again] = packages("p", 3), damaged = made(old, OLD), items = [good, damaged, made(again, NEW)];
  const targetOptions = { "123rf": { formats: RF123_FORMATS, combineTitleDescription: false } };

  it("⇪ Upload leaves it out, whole", () => {
    const plan = buildStockUploadPlan({ items, checkedIds: items.map((i) => i.id), presets: [RF123_PRESET], checkedTargets: ["123rf"], formats: RF123_FORMATS, targetOptions, submittedBadgeIdsByItem: {} });
    expect([...new Set(plan.tasks.map((t) => t.itemId))]).toEqual([good.id, again.id]);
    expect([...new Set(plan.skippedMissing.map((s) => s.itemId))]).toEqual([damaged.id]);
  });

  it("the factory and Auto upload do not draw it", () => {
    const pool = stockPool(RF123_PRESET, { items, presetState: { ...DEFAULT_STOCK_STATE, targetOptions }, rowBadges: badgesOn({}), combine: false });
    expect(planFactory({ lines: [{ id: "l", count: 5, filter: { ...ALL_STOCK_FILTER } }] }, pool).lines[0]).toMatchObject({ ready: 2, icons: 2 });
  });

  it("its row says why and what to do — once", () => {
    const wanted = [{ stock: RF123_PRESET, formats: RF123_FORMATS, badges: new Set<string | undefined>() }];
    const text = (item: ExportedItem) => renderToStaticMarkup(<><DamagedFilesNote item={item} /><MissingFilesNote item={item} wanted={wanted} rowBadges={badgesOn({})} /></>).replace(/<[^>]*>/g, "").trim();
    expect(text(damaged)).toBe("✗ Parts of the drawing are missing in these files — export it again. It will not be uploaded");
    expect(text(good)).toBe("");
  });
});
