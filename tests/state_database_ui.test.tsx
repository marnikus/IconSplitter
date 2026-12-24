// @vitest-environment happy-dom
// state_database_ui.test.tsx — the start of the page and the sign in the top bar (2026-12-24,
// ui/storagegate.ts, ui/StorageStatus.tsx; docs/current/sor/state-database.md).
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { idbGet, idbGetAllKeys, idbPut, PREVIEW_STORE, SCANS_STORE } from "../src/batch/store";
import { clearStoredPreviews, loadStoredPreviews, saveStoredPreview } from "../src/batch/previewPersist";
import { attachDatabase, ATTACHED_KEY } from "../src/state/dbattach";
import { detachDatabase, flushState } from "../src/state/dbstate";
import { holdKeyStorage, readKey, setKeyStorage, writeKey } from "../src/state/safestorage";
import { loadScanSnapshot, saveScanSnapshot } from "../src/stockupload/scansnapshot";
import { restoreNewerLists, backupList } from "../src/svgBuilder/listbackup";
import { openStorage } from "../src/ui/storagegate";
import StorageStatus from "../src/ui/StorageStatus";
import { FakeDir } from "./helpers/fakefs";
import { waitUntil } from "./helpers/quiet";
import { startStateHelper, type StateHelper } from "./helpers/statedb";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const PROMPT = "iconSplitter.svg.prompt.v1";
let helper: StateHelper, root: HTMLDivElement;
const q = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
beforeEach(() => { localStorage.clear(); helper = startStateHelper(); root = document.body.appendChild(document.createElement("div")); });
afterEach(async () => { detachDatabase(); setKeyStorage(null); await helper.close(); vi.unstubAllGlobals(); });
const status = async (reload = () => undefined as void) => { await act(async () => { createRoot(root).render(<StorageStatus reload={reload} lookMs={20} />); }); };

describe("the start of the page", () => {
  it("nothing may be read before the storage is decided", () => {
    holdKeyStorage();
    expect(() => readKey(PROMPT)).toThrow(/before the database/);
  });

  it("goes on by itself as soon as the database answers", async () => {
    await helper.post("/library/state/put", { items: [{ key: PROMPT, text: "mine" }] });
    localStorage.setItem(ATTACHED_KEY, JSON.stringify({ v: 1, url: "http://127.0.0.1:47391", path: "C:\\x\\library.sqlite" }));
    helper.down = true;
    const opened = openStorage(root, { againMs: 20, sayAfterMs: 10 });
    await waitUntil(() => q("storage-gate") !== null, "the page says what it waits for");
    expect(q("storage-gate")!.textContent).toMatch(/run_ftp_bridge\.bat/);
    expect(q("storage-gate")!.textContent).toContain("C:\\x\\library.sqlite");
    helper.down = false;
    await opened;
    expect(q("storage-gate")).toBeNull();
    expect(readKey(PROMPT)).toBe("mine");
  });

  it("can be opened without it — then nothing is saved, not over the real settings either, and that stays said", async () => {
    await attachDatabase();
    writeKey(PROMPT, "mine");
    await flushState();
    detachDatabase();
    helper.down = true;
    const opened = openStorage(root, { againMs: 20, sayAfterMs: 5 });
    await waitUntil(() => q("storage-gate-without") !== null, "the way around");
    q("storage-gate-without")!.click();
    await opened;
    writeKey(PROMPT, "typed meanwhile");
    expect(readKey(PROMPT)).toBe("typed meanwhile");
    expect(Object.keys(localStorage)).toEqual([ATTACHED_KEY]);
    await status();
    expect(q("storage-status")!.textContent).toMatch(/nothing is saved/i);
    helper.down = false;
    expect(await helper.text(PROMPT)).toBe("mine");
  });
});

describe("the sign in the top bar", () => {
  it("says that everything is saved, and where", async () => {
    await openStorage(root);
    await status();
    expect(q("storage-status")!.dataset.state).toBe("saved");
    expect(q("storage-status")!.title).toMatch(/library\.sqlite/);
  });

  it("says when changes are not saved yet, and goes back when they are", async () => {
    await openStorage(root);
    await status();
    helper.down = true;
    await act(async () => { writeKey(PROMPT, "x"); await flushState(40); });
    expect(q("storage-status")!.dataset.state).toBe("waiting");
    expect(q("storage-status")!.textContent).toMatch(/1 change/);
    helper.down = false;
    await act(async () => { await flushState(); });
    expect(q("storage-status")!.dataset.state).toBe("saved");
  });

  it("an app that began in the browser moves by itself once the helper is there", async () => {
    helper.old = true;
    localStorage.setItem(PROMPT, "mine");
    await openStorage(root);
    const reload = vi.fn();
    await status(reload);
    expect(q("storage-status")!.dataset.state).toBe("browser");
    await new Promise((r) => setTimeout(r, 60));
    expect(reload).not.toHaveBeenCalled();
    helper.old = false;
    await waitUntil(() => reload.mock.calls.length > 0, "the page is loaded again");
  });

  it("is not there at all in an app that was not started by the page (tests, stand-ins)", async () => {
    await status();
    expect(q("storage-status")).toBeNull();
  });
});

describe("what the app can make again is out of the browser too", () => {
  const preview = (relPath: string) => ({ relPath, count: 1, thumbs: ["data:image/png;base64,AAAA"], boxes: [], status: "done" as const, key: "k" });

  it("split previews: kept by the helper; those of before move along; Clear takes a folder's away", async () => {
    await idbPut(PREVIEW_STORE, "icons::old.png", { ...preview("old.png"), rootName: "icons", at: 1 });
    await openStorage(root);
    expect([...(await loadStoredPreviews("icons")).keys()]).toEqual(["old.png"]);
    saveStoredPreview("icons", preview("new.png"));
    saveStoredPreview("other", preview("else.png"));
    await vi.waitFor(async () => expect([...(await loadStoredPreviews("icons")).keys()].sort()).toEqual(["new.png", "old.png"]));
    expect(await idbGetAllKeys(PREVIEW_STORE)).toEqual([]);
    await clearStoredPreviews("icons");
    expect((await loadStoredPreviews("icons")).size).toBe(0);
    await vi.waitFor(async () => expect((await loadStoredPreviews("other")).size).toBe(1));
  });

  it("the Upload tab's last scan", async () => {
    await openStorage(root);
    const dir = new FakeDir("stock");
    const found = { items: [], corruptRecords: ["a"], unreadable: [], audit: { folders: 1 } };
    expect(await saveScanSnapshot(dir, found as never)).toBe(true);
    expect(await loadScanSnapshot(dir)).toMatchObject({ corruptRecords: ["a"] });
    expect(await idbGetAllKeys(SCANS_STORE)).toEqual([]);
  });

  it("the builder's lists need no second copy in the browser any more", async () => {
    await openStorage(root);
    expect(await backupList("templates", "[]", true)).toBe(true);
    expect(await idbGet("builderLists", "templates")).toBeFalsy();
    expect(await restoreNewerLists({ templates: [], artboards: [] })).toBeNull();
  });
});
