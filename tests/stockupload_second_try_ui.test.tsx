// @vitest-environment happy-dom
// "↻ Second attempt" as the user sees it (2026-12-30): beside the image in the list, in the upload history, and in a factory's line.

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setAside } from "../src/lib/stockupload/secondtry";
import { replaceStockUploadBatches, resetStockUploadBatches } from "../src/stockupload/batchhistorystore";
import SecondTryBadge from "../src/stockupload/SecondTryBadge";
import type { LinePlan } from "../src/stockupload/factorydraw";
import { LineReady } from "../src/stockupload/StockFactoryCard";
import StockUploadHistoryDialog from "../src/stockupload/StockUploadHistoryDialog";
import type { StockUploadApi } from "../src/stockupload/useStockUpload";
import { badgesOn } from "./helpers/factoryitems";

let host: HTMLDivElement;
let root: Root;
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const show = async (node: React.ReactNode) => { await act(async () => { root.render(node); }); };
const panel = () => ({
  model: { rootToken: 0 }, rootRef: { current: null }, closeDialog: vi.fn(), selectIds: vi.fn(), visible: [],
  presetState: { activePresetId: "123rf", presets: [{ id: "123rf", name: "123RF" }] },
}) as unknown as StockUploadApi;

beforeEach(() => {
  localStorage.clear();
  resetStockUploadBatches();
  const files = ["star.eps", "star.jpg", "sun.eps", "sun.jpg"].map((fileName) => ({ itemId: `id-${fileName.split(".")[0]}`, fileName, format: "eps" as const, relPath: null, fullPath: null }));
  const run = { id: "run-a", stockId: "123rf", stockName: "123RF", uploadedAt: "2026-12-30T10:00:00.000Z", uploadedCount: 4, failedCount: 0, cancelled: false, rootPath: "", files };
  replaceStockUploadBatches(setAside([run], new Set(["123rf"]), [{ name: "0001-star", why: "Vector is in process queue now." }], "2026-12-30T11:00:00.000Z").batches);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  host.remove();
});

describe("↻ Second attempt", () => {
  it("stands beside the image with 123RF's words, and goes away with the badge", async () => {
    await show(<><SecondTryBadge itemId="id-star" state={badgesOn({})} /><SecondTryBadge itemId="id-sun" state={badgesOn({})} /></>);
    expect(byId("stock-second-try-id-star")!.textContent).toBe("↻ Second attempt · 123RF");
    expect(byId("stock-second-try-id-star")!.title).toMatch(/^Vector is in process queue now\. \(.*next upload.*badge 123RF/s);
    expect(byId("stock-second-try-id-sun")).toBeNull();
    await show(<SecondTryBadge itemId="id-star" state={badgesOn({ "id-star": ["123rf"] })} />);
    expect(byId("stock-second-try-id-star")).toBeNull();
  });

  it("is told apart from the uploaded files in the history", async () => {
    await show(<StockUploadHistoryDialog g={panel()} />);
    const run = byId("stock-upload-history-batch-run-a")!;
    expect(run.textContent).toMatch(/2 files uploaded.*↻ 1 for a second attempt/);
    expect(byId("stock-history-numbers")!.textContent).toMatch(/^2 uploaded/);
    await act(async () => { run.click(); });
    expect([...document.querySelectorAll(".stock-history-file-name")].map((el) => el.textContent)).toEqual([
      "star.eps↻ Second attempt", "star.jpg↻ Second attempt", "sun.eps", "sun.jpg",
    ]);
  });

  it("is said in a factory's line", async () => {
    const line = { line: { count: 15 }, icons: 15, ready: 30, again: 2, taken: 0, deletedIcon: 0, notRenamed: 0, noMetadata: 0, noFile: 0, lacks: [] } as unknown as LinePlan;
    await show(<LineReady line={line} testid="line" />);
    expect(byId("line")!.textContent).toBe("15 of 30 ready · ↻ 2 for a second attempt");
  });
});
