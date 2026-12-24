// @vitest-environment happy-dom
// stockupload_auto_lease.test.tsx — Auto upload is on in every browser since its settings are in the database; only one
// window does the work, or the same icons would go up twice (2026-12-24, stockupload/useAutoUpload.ts;
// docs/current/sor/stock-upload-auto.md).
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { attachDatabase } from "../src/state/dbattach";
import { detachDatabase } from "../src/state/dbstate";
import { AUTO_LEASE, useAutoUpload } from "../src/stockupload/useAutoUpload";
import type { StockUploadApi } from "../src/stockupload/useStockUpload";
import { waitUntil } from "./helpers/quiet";
import { startStateHelper, type StateHelper } from "./helpers/statedb";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let helper: StateHelper, ui: Root;
const other = (o: object = {}) => helper.post("/library/state/lease", { name: AUTO_LEASE, id: "another browser", ...o });
function Probe() { return <i data-testid="mine">{String(useAutoUpload({} as StockUploadApi, 20))}</i>; }
const mine = () => document.querySelector("[data-testid=mine]")?.textContent;
const open = async () => { ui = createRoot(document.body.appendChild(document.createElement("div"))); await act(async () => { ui.render(<Probe />); }); };
beforeEach(() => { localStorage.clear(); document.body.replaceChildren(); helper = startStateHelper(); });
afterEach(async () => { await act(async () => { ui.unmount(); }); await other({ release: true }); detachDatabase(); await helper.close(); vi.unstubAllGlobals(); });

it("waits while another browser has it, and takes over when that one lets go", async () => {
  await attachDatabase();
  await other();
  await open();
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
  expect(mine()).toBe("false");
  await other({ release: true });
  await waitUntil(() => mine() === "true", "it is this window's turn");
  expect(await other()).toMatchObject({ mine: false });
});

it("keeps it while the helper restarts, and gives it back when the window closes", async () => {
  await attachDatabase();
  await open();
  await waitUntil(() => mine() === "true", "nobody else has it");
  helper.down = true;
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
  expect(mine()).toBe("true");
  helper.down = false;
  await act(async () => { ui.unmount(); });
  await vi.waitFor(async () => expect(await other()).toMatchObject({ mine: true }));
  ui = createRoot(document.createElement("div"));
});

it("an app without the database works alone, as before", async () => {
  helper.down = true;
  await open();
  expect(mine()).toBe("true");
});
