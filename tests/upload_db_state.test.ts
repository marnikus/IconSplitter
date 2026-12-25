// upload_db_state.test.ts — is what the database has still this row's own (2026-12-25, docs/current/sor/library-save-to-db.md)?
import { describe, expect, it } from "vitest";
import { withDrawnPicture } from "../src/library/sheetpicture";
import type { SavedPackage } from "../src/library/packagenotes";
import type { ExportRecord } from "../src/lib/upload/export";
import { settingsFingerprint, DEFAULT_UPLOAD_SETTINGS } from "../src/lib/upload/settings";
import { dbStemOf, uploadDbState } from "../src/upload/dbstate";
import type { UploadRow } from "../src/upload/types";
import { packageOf, sheetSvg } from "./helpers/sheetpackage";

const LONG = "Set_of_assorted_weather_icons_providing_clear_symbols_for_forecast_pages";
const row = (recorded: string | null): UploadRow => ({
  source: { id: "fog", svgName: "fog_AI.svg", svgPath: "a/fog_AI.svg", version: 1 }, sourceHash: "h", meta: { metadata: null, state: "empty" },
  record: recorded === null ? null : { uploadName: recorded },
}) as unknown as UploadRow;
const saved = (name: string): SavedPackage => ({ at: "2026-12-25T10:00:00.000Z", name, eps: true, source: { svgPath: "a/fog_AI.svg", version: 1, fingerprint: "h" },
  settings: settingsFingerprint(DEFAULT_UPLOAD_SETTINGS), metadata: null, sheetState: null });
const HYPHENS = "apple-and-carrot_0";
const plain = (patch: Partial<UploadRow>): UploadRow => ({ ...row(null), ...patch, source: { ...row(null).source, svgName: `${HYPHENS}_AI.svg` } }) as UploadRow;
const state = (name: string, recorded: string | null, eps = true) => uploadDbState({ row: row(recorded), saved: { ...saved(name), eps }, settings: DEFAULT_UPLOAD_SETTINGS, uploadName: LONG });

describe("the database note's answer", () => {
  it("a name the export folder had to cut is the same name; another one is not", () => {
    const cut = "Set_of_assorted_weather_icons";
    expect(state(LONG, null)).toBe("in");
    expect(state(cut, cut)).toBe("in"); // the export said so itself
    expect(state(cut, null)).toBe("changed"); // no export cut it: it was given more words since
    expect(state("Fog", "Fog")).toBe("changed");
  });

  it("a working name with hyphens is kept as it is, before and after an export recorded it", () => {
    const settings = DEFAULT_UPLOAD_SETTINGS, asIs = saved(HYPHENS);
    for (const r of [plain({}), plain({ record: { uploadName: HYPHENS } as ExportRecord })]) {
      expect(dbStemOf(r, null)).toBe(HYPHENS);
      expect(uploadDbState({ row: r, saved: asIs, settings, uploadName: null })).toBe("in");
      expect(uploadDbState({ row: r, saved: saved("apple_and_carrot_0"), settings, uploadName: null })).toBe("in"); // a second export writes it so
      expect(uploadDbState({ row: r, saved: asIs, settings, uploadName: "Fruit" })).toBe("changed");
    }
  });

  it("says when only the EPS is missing", () => { expect(state(LONG, null, false)).toBe("no-eps"); });
});

describe("an artboard's picture in the database", () => {
  it("is only promised: its size follows the sheet, or the megapixels when it does not follow it", async () => {
    const { record } = await packageOf(sheetSvg(), { jpegMatchArtboard: true });
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000" viewBox="0 0 1600 1000"><path stroke-width="9"/></svg>';
    const drawn = withDrawnPicture(record, svg, "sheet");
    expect(drawn.outputs.jpg).toEqual({ path: "sheet.jpg", bytes: 0, hash: "" });
    expect(drawn.jpeg).toMatchObject({ width: 1600, height: 1000, megapixels: 1.6 });
    const settings = { ...record.settings, effective: { ...record.settings.effective, jpegMatchArtboard: false, jpegMegapixels: 16 } };
    const sized = withDrawnPicture({ ...record, settings }, svg, "sheet").jpeg;
    expect(sized.width * sized.height / 1e6).toBeCloseTo(16, 0);
    expect(withDrawnPicture({ ...record, outputs: { ...record.outputs, jpg: drawn.outputs.jpg } } as ExportRecord, svg, "x").outputs.jpg!.path).toBe("sheet.jpg"); // one that is there stays
  });
});
