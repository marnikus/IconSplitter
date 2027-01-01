// @vitest-environment happy-dom
// stockupload_names_by_text.test.ts — “Accept & embed” on the Upload tab names the files after the text it put into them
// (2027-01-01, docs/current/sor/upload-auto-name.md). The renaming itself is upload_rename_ui's.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ExportedItem } from "../src/lib/stockupload/types";
import { buildUploadName } from "../src/lib/upload/uploadname";
import { recordSiteUploadStatus, resetStockHistory } from "../src/stockupload/historystore";
import { renameAfterText } from "../src/stockupload/renameops";
import { setLibraryMode } from "../src/state/librarymode";
import { clearUploadNamesInMemory, getUploadName } from "../src/upload/uploadnamestore";

const renamed = vi.hoisted(() => vi.fn());
vi.mock("../src/upload/renameexport", () => ({ renameExportPackage: renamed }));

const OLD = { title: "Green tea", description: "A leaf in a glass" }, NOW = { title: "Hot coffee cup", description: "Steam rises from it" };
const item = (stem: string, metadata: object | null = OLD) => ({ id: "a", stem, exportDir: "cup/export", recordPath: "cup/export/export.json", record: { workName: "cup", metadata } }) as unknown as ExportedItem;
const deps = (uploading = false) => ({ model: { uploading, drafts: {} }, items: [], checked: [], r: { root: { current: {} }, scan: { scanKey: { current: "k" } } }, dispatch: vi.fn(), say: vi.fn(), runScan: vi.fn() }) as never;

beforeEach(() => {
  localStorage.clear(); clearUploadNamesInMemory(); resetStockHistory();
  renamed.mockReset().mockImplementation(async ({ nextUploadName }: { nextUploadName: string }) => ({ ok: true, diskRenamed: true, uploadName: nextUploadName, record: null }));
});

describe("the files' name after a text was embedded", () => {
  it("under the working name, or one made from the text before: the new text's", async () => {
    for (const [stem, had] of [["cup", null], ["cup", OLD], [buildUploadName(OLD), OLD]] as const) {
      renamed.mockClear();
      await renameAfterText(deps(), item(stem, had), NOW);
      expect(renamed.mock.calls.map(([a]) => [a.exportDir, a.workName, a.nextUploadName])).toEqual([["cup/export", "cup", buildUploadName(NOW)]]);
      expect(getUploadName("a")).toBe(buildUploadName(NOW));
    }
  });
  it("files that lost their text on 🗄 Database: the icon's own one says whether the name was made from it", async () => {
    setLibraryMode("database");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, icons: [{ id: "a", ...OLD }] }))));
    await renameAfterText(deps(), item("My_own_name", null), NOW);
    expect(renamed).not.toHaveBeenCalled();
    await renameAfterText(deps(), item(buildUploadName(OLD), null), NOW);
    expect(renamed.mock.calls.map(([a]) => a.nextUploadName)).toEqual([buildUploadName(NOW)]);
    vi.unstubAllGlobals(); setLibraryMode("folder");
  });
  it("typed by the user, sent to a stock, right already, or an upload is running: as it is", async () => {
    await renameAfterText(deps(), item("My_own_name"), NOW);
    await renameAfterText(deps(), item(buildUploadName(NOW)), NOW);
    await renameAfterText(deps(true), item("cup"), NOW);
    recordSiteUploadStatus("a", "adobe-stock", { status: "uploaded", formats: [], uploadedAt: "2026-12-30T10:00:00.000Z", error: null });
    await renameAfterText(deps(), item(buildUploadName(OLD)), NOW);
    expect(renamed).not.toHaveBeenCalled();
  });
});
