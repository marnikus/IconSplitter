// @vitest-environment happy-dom
// state_database_switch.test.ts — ⚙ Databases moves the app to another file: the settings come along where that file has
// none, the upload records become one, and the page loads again (2026-12-24, library/switchdb.ts;
// docs/current/sor/state-database.md).
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDatabaseFile, linkDatabaseFile } from "../src/lib/library/databases";
import { joinLibraryStores } from "../src/library/docsync";
import { switchDatabase } from "../src/library/switchdb";
import { attachDatabase, ATTACHED_KEY } from "../src/state/dbattach";
import { currentDatabase, detachDatabase, flushState } from "../src/state/dbstate";
import { readKey, writeKey } from "../src/state/safestorage";
import { getStockUploadBatches, adoptStockUploadBatches } from "../src/stockupload/batchhistorystore";
import { startStateHelper, type StateHelper } from "./helpers/statedb";

const PROMPT = "iconSplitter.svg.prompt.v1", STYLE = "iconSplitter.svg.styles.v1", RUNS = "iconSplitter.stockUpload.batches.v1";
const run = (id: string, uploadedAt: string) => ({ id, stockId: "adobe", stockName: "Adobe Stock", uploadedAt, uploadedCount: 1, failedCount: 0, cancelled: false, rootPath: "F:\\x",
  files: [{ itemId: "item-1", fileName: "a.eps", format: "eps", relPath: "p/export/a.eps", fullPath: "F:\\x\\p\\export\\a.eps" }] });
const runs = (...list: object[]) => JSON.stringify({ v: 1, batches: list });
let helper: StateHelper, reload: ReturnType<typeof vi.fn<() => void>>;
beforeEach(async () => { localStorage.clear(); helper = startStateHelper(); reload = vi.fn<() => void>(); await attachDatabase(); joinLibraryStores(); });
afterEach(async () => { detachDatabase(); await helper.close(); vi.unstubAllGlobals(); });

describe("another database", () => {
  it("a new one takes the settings along; the page loads again and finds the new file", async () => {
    writeKey(PROMPT, "draw a cat");
    const got = await switchDatabase(() => createDatabaseFile("second"), reload);
    expect(got.ok).toBe(true);
    expect(currentDatabase()).toMatch(/second\.sqlite$/);
    expect(await helper.text(PROMPT)).toBe("draw a cat");
    expect(JSON.parse(localStorage.getItem(ATTACHED_KEY)!)).toMatchObject({ path: expect.stringMatching(/second\.sqlite$/) });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("one that has settings keeps its own; the one left behind is not changed", async () => {
    const first = currentDatabase()!;
    writeKey(PROMPT, "first");
    await switchDatabase(() => createDatabaseFile("second"), reload);
    writeKey(PROMPT, "second");
    writeKey(STYLE, "only there");
    await flushState();
    await switchDatabase(() => linkDatabaseFile(first), reload);
    expect(readKey(PROMPT)).toBe("first");
    expect(await helper.text(STYLE)).toBe("only there");
  });

  it("the upload records of both are one afterwards", async () => {
    const first = currentDatabase()!;
    adoptStockUploadBatches(runs(run("one", "2026-12-20T10:00:00.000Z")));
    await flushState();
    await helper.post("/library/databases/create", { path: "second" });
    await helper.post("/library/state/put", { items: [{ key: RUNS, text: runs(run("two", "2026-12-21T10:00:00.000Z")) }] });
    const second = (await helper.post("/library/databases/use", { path: first })).databases as Array<{ path: string }>;
    await switchDatabase(() => linkDatabaseFile(second.find((d) => d.path !== first)!.path), reload);
    expect(getStockUploadBatches().map((b) => b.id)).toEqual(["one", "two"]);
    expect(await helper.text(RUNS)).toMatch(/"one".*"two"/);
  });

  it("is refused while the last changes are not saved, and nothing is loaded again", async () => {
    helper.down = true;
    writeKey(PROMPT, "x");
    const change = vi.fn();
    expect(await switchDatabase(change, reload, 40)).toMatchObject({ ok: false, reason: expect.stringMatching(/not saved/) });
    expect(change).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it("choosing the one in use again changes nothing", async () => {
    const first = currentDatabase()!;
    expect((await switchDatabase(() => linkDatabaseFile(first), reload)).ok).toBe(true);
    expect(reload).not.toHaveBeenCalled();
  });
});
