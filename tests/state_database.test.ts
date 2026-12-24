// @vitest-environment happy-dom
// state_database.test.ts — everything the app saves goes to the database, nothing stays in the browser (2026-12-24,
// docs/current/sor/state-database.md). User: "everything we save we save in database now … nothing store in browser
// memory" — after "this browser's storage is full — the change is kept only until the page is reloaded".
// The helper's real code and a real SQLite file answer.
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { attachDatabase, ATTACHED_KEY } from "../src/state/dbattach";
import { currentDatabase, detachDatabase, flushState, pullState, saveStatus } from "../src/state/dbstate";
import { UNSENT_PREFIX } from "../src/state/unsent";
import { hasKey, readKey, removeKey, storedKeys, writeKey, writeKeyChecked } from "../src/state/safestorage";
import { startStateHelper, type StateHelper } from "./helpers/statedb";

const PROMPT = "iconSplitter.svg.prompt.v1", FACTORIES = "iconSplitter.stockUpload.factories.v1", RUNS = "iconSplitter.stockUpload.batches.v1";
let helper: StateHelper;
beforeEach(() => { localStorage.clear(); helper = startStateHelper(); });
afterEach(async () => { detachDatabase(); await helper.close(); vi.unstubAllGlobals(); vi.useRealTimers(); });

const kept = () => Object.keys(localStorage).filter((k) => k !== ATTACHED_KEY).sort();
/** The page is opened (again): what is in memory is gone. */
const start = async () => { detachDatabase(); return attachDatabase(); };

describe("with the database", () => {
  it("a change is in the database at once and nowhere in the browser", async () => {
    expect(await start()).toMatchObject({ state: "database" });
    writeKey(PROMPT, "draw a cat");
    expect(readKey(PROMPT)).toBe("draw a cat"); // every reader sees it in the same moment
    expect(await flushState()).toBe(true);
    expect(await helper.text(PROMPT)).toBe("draw a cat");
    expect(kept()).toEqual([]);
    await start();
    expect(readKey(PROMPT)).toBe("draw a cat");
  });

  it("holds far more than the browser's 5 MB, and never says it is full", async () => {
    await start();
    const big = "x".repeat(9_000_000);
    expect(writeKeyChecked("iconSplitter.history.v1", big)).toBe("ok");
    expect(await flushState()).toBe(true);
    await start();
    expect(readKey("iconSplitter.history.v1")).toHaveLength(9_000_000);
  });

  it("a removed one is gone after a restart too", async () => {
    await start();
    writeKey(PROMPT, "x");
    await flushState();
    removeKey(PROMPT);
    expect(hasKey(PROMPT)).toBe(false);
    await flushState();
    await start();
    expect(readKey(PROMPT)).toBeNull();
    expect(storedKeys()).toEqual([]);
  });

  it("many changes in one moment are one request, and the same text again is none", async () => {
    await start();
    helper.calls.length = 0;
    for (let n = 0; n < 50; n++) writeKey(PROMPT, `text ${n}`);
    writeKey("iconSplitter.log.v1", "l");
    await flushState();
    expect(helper.calls.map((c) => c.url)).toEqual(["/library/state/put"]);
    writeKey(PROMPT, "text 49");
    await flushState();
    expect(helper.calls).toHaveLength(1);
  });
});

describe("the move out of the browser", () => {
  it("everything the browser holds is in the database, read back, and then taken out of the browser", async () => {
    localStorage.setItem(PROMPT, "my prompt");
    localStorage.setItem("batch-prefs-v1", '{"thumb":90}');
    localStorage.setItem(FACTORIES, '{"v":1,"factories":[],"removed":{}}');
    localStorage.setItem("someone.else", "not ours");
    const got = await start();
    expect(got).toMatchObject({ state: "database", moved: 3 });
    expect(readKey(PROMPT)).toBe("my prompt");
    expect(await helper.text("batch-prefs-v1")).toBe('{"thumb":90}');
    expect(kept()).toEqual(["someone.else"]);
  });

  it("nothing leaves the browser when the database did not really take it", async () => {
    localStorage.setItem(PROMPT, "my prompt");
    const real = helper.fetch;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (!url.endsWith("/library/state/put")) return real(url, init);
      return new Response(JSON.stringify({ ok: true, path: "x", before: 0, rev: 1, saved: { [PROMPT]: 1 }, conflicts: {} })); // says yes, keeps nothing
    });
    expect(await start()).toMatchObject({ state: "browser" });
    expect(localStorage.getItem(PROMPT)).toBe("my prompt");
    expect(readKey(PROMPT)).toBe("my prompt");
  });

  it("a second browser takes the database's settings; its own older ones are kept aside, not lost and not used", async () => {
    await helper.post("/library/state/put", { items: [{ key: PROMPT, text: "the real one" }] });
    localStorage.setItem(PROMPT, "an old one of this browser");
    localStorage.setItem("iconSplitter.log.v1", "only here");
    await start();
    expect(readKey(PROMPT)).toBe("the real one");
    expect(readKey("iconSplitter.log.v1")).toBe("only here");
    expect(kept()).toEqual([]);
    const aside = helper.calls.find((c) => c.url === "/library/state/aside");
    expect(aside?.body.items).toEqual([{ key: PROMPT, text: "an old one of this browser" }]);
  });

  it("builder lists the full browser had refused (kept in its own database, newer) are the ones that move", async () => {
    const { idbPut, idbGet, LISTS_STORE } = await import("../src/batch/store");
    localStorage.setItem("iconSplitter.svgBuilder.templates.v1", '["old"]');
    localStorage.setItem("iconSplitter.svgBuilder.artboards.v1", '["current"]');
    localStorage.setItem("iconSplitter.svgBuilder.listStamps.v1", '{"templates":100,"artboards":200}');
    await idbPut(LISTS_STORE, "templates", { stamp: 150, json: '["old","registered since"]' });
    await idbPut(LISTS_STORE, "artboards", { stamp: 200, json: '["current"]' });
    await start();
    expect(readKey("iconSplitter.svgBuilder.templates.v1")).toBe('["old","registered since"]');
    expect(readKey("iconSplitter.svgBuilder.artboards.v1")).toBe('["current"]');
    expect(await idbGet(LISTS_STORE, "templates")).toBeFalsy(); // moved, not copied
  });
});

describe("upload records both sides changed are joined, never replaced", () => {
  it("a run only this browser knows and one only the database knows are both there", async () => {
    const run = (id: string, at: string) => ({ id, stockId: "adobe-stock", stockName: "Adobe Stock", uploadedAt: at, uploadedCount: 1, failedCount: 0, cancelled: false, rootPath: "F:\\x",
      files: [{ itemId: "item-1", fileName: "a.eps", format: "eps", relPath: "p/export/a.eps", fullPath: "F:\\x\\p\\export\\a.eps" }] });
    await helper.post("/library/state/put", { items: [{ key: RUNS, text: JSON.stringify({ v: 1, batches: [run("db", "2026-12-20T10:00:00.000Z")] }) }] });
    localStorage.setItem(RUNS, JSON.stringify({ v: 1, batches: [run("here", "2026-12-21T10:00:00.000Z")] }));
    vi.resetModules(); // the stores load after the database is there, as in the app
    const attach = await import("../src/state/dbattach"), state = await import("../src/state/dbstate");
    await attach.attachDatabase();
    const { getStockUploadBatches } = await import("../src/stockupload/batchhistorystore");
    const { joinLibraryStores } = await import("../src/library/docsync");
    joinLibraryStores();
    expect(getStockUploadBatches().map((b) => b.id)).toEqual(["db", "here"]);
    await state.flushState();
    expect(await helper.text(RUNS)).toMatch(/"db".*"here"/);
    expect(kept()).toEqual([]);
    state.detachDatabase();
  });
});

describe("the helper is away", () => {
  it("changes wait, are kept in the browser only until the database has them, and arrive by themselves", async () => {
    await start();
    helper.down = true;
    writeKey(PROMPT, "made while it was away");
    expect(await flushState(60)).toBe(false);
    expect(saveStatus()).toMatchObject({ waiting: 1, problem: expect.stringMatching(/helper/) });
    expect(kept()).toHaveLength(1);
    expect(kept()[0].startsWith(UNSENT_PREFIX)).toBe(true);
    helper.down = false;
    expect(await flushState()).toBe(true);
    expect(await helper.text(PROMPT)).toBe("made while it was away");
    expect(saveStatus()).toMatchObject({ waiting: 0, problem: null });
    expect(kept()).toEqual([]);
  });

  it("a page closed meanwhile: the next start delivers them", async () => {
    await start();
    helper.down = true;
    writeKey(PROMPT, "last words");
    window.dispatchEvent(new Event("pagehide"));
    detachDatabase();
    helper.down = false;
    await attachDatabase();
    expect(readKey(PROMPT)).toBe("last words");
    await flushState();
    expect(await helper.text(PROMPT)).toBe("last words");
    expect(kept()).toEqual([]);
  });

  it("…but not over something saved later from elsewhere", async () => {
    await start();
    helper.down = true;
    writeKey(PROMPT, "older");
    window.dispatchEvent(new Event("pagehide"));
    detachDatabase();
    await new Promise((r) => setTimeout(r, 15));
    await helper.post("/library/state/put", { items: [{ key: PROMPT, text: "newer" }] });
    helper.down = false;
    await attachDatabase();
    expect(readKey(PROMPT)).toBe("newer");
  });

  it("at the start, a browser that was moved never opens on empty settings: it says so and waits", async () => {
    await start();
    detachDatabase();
    helper.down = true;
    expect(await attachDatabase()).toMatchObject({ state: "waiting", reason: expect.stringMatching(/helper/), path: expect.stringMatching(/library\.sqlite$/) });
  });

  it("a browser that was never moved works as before, in the browser", async () => {
    helper.down = true;
    localStorage.setItem(PROMPT, "here");
    expect(await start()).toMatchObject({ state: "browser" });
    writeKey(PROMPT, "changed");
    expect(localStorage.getItem(PROMPT)).toBe("changed");
    expect(currentDatabase()).toBeNull();
  });

  it("so does one with a helper of the version before", async () => {
    helper.old = true;
    localStorage.setItem(PROMPT, "here");
    expect(await start()).toMatchObject({ state: "browser" });
    expect(localStorage.getItem(PROMPT)).toBe("here");
  });
});

describe("two windows", () => {
  it("what another browser saved is taken on the next look, and the page is told like by any other window", async () => {
    await start();
    const told: Array<string | null> = [];
    const listen = (e: StorageEvent) => told.push(e.key);
    window.addEventListener("storage", listen);
    await helper.post("/library/state/put", { items: [{ key: PROMPT, text: "from another browser" }] });
    await pullState();
    window.removeEventListener("storage", listen);
    expect(readKey(PROMPT)).toBe("from another browser");
    expect(told).toEqual([PROMPT]);
  });

  it("a change made on an older copy: the user's last change counts", async () => {
    await start();
    writeKey(PROMPT, "one");
    await flushState();
    await helper.post("/library/state/put", { items: [{ key: PROMPT, text: "two, elsewhere" }] });
    writeKey(PROMPT, "three, here");
    expect(await flushState()).toBe(true);
    expect(await helper.text(PROMPT)).toBe("three, here");
  });

  it("the app was moved to another database in another window: this one stops saving and says so", async () => {
    await start();
    await helper.post("/library/databases/create", { path: "second" });
    writeKey(PROMPT, "for the first one");
    expect(await flushState(60)).toBe(false);
    expect(saveStatus()).toMatchObject({ moved: true });
    expect(await helper.text(PROMPT)).toBeUndefined();
  });
});
