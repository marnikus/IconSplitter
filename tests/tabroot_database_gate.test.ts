// @vitest-environment happy-dom
// tabroot_database_gate.test.ts — the one gate every remembered folder passes (2026-12-28, state/tabroot.ts;
// docs/current/sor/database-without-folders.md). On 🗄 Database no key is looked up in the browser's store, whoever asks
// is named in the log, and a tab's start opens nothing. On 📁 Folders all of it is as before.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadHandles } from "../src/batch/store";
import { getLogState } from "../src/log/logstore";
import { setLibraryMode } from "../src/state/librarymode";
import { bootTabRoot, rememberTabRoot, resetTabRoots, ROOT_KEYS, storedRoot, TAB_ROOTS, workingRoot } from "../src/state/tabroot";
import { FakeDir } from "./helpers/fakefs";

const kept = new Map<string, unknown>();
vi.mock("../src/batch/store", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/batch/store")>(),
  saveHandles: vi.fn(async (key: string, value: unknown) => { kept.set(key, value); }),
  loadHandles: vi.fn(async (key: string) => kept.get(key) ?? null),
}));
const entriesOf = (action: string) => getLogState().entries.filter((e) => e.action === action);
const SHEETS = "__svgBuilderSheets__", keys = [...Object.values(ROOT_KEYS), SHEETS];
beforeEach(() => {
  localStorage.clear(); resetTabRoots(); kept.clear();
  for (const key of keys) kept.set(key, { source: new FakeDir(key) });
  vi.mocked(loadHandles).mockClear();
});

describe("the gate of 🗄 Database", () => {
  it.each(keys)("%s: no folder is looked up, and the log says who asked", async (key) => {
    setLibraryMode("database");
    const before = entriesOf("folder-not-opened").length;
    expect([await storedRoot(key), await workingRoot(key)]).toEqual([null, null]);
    expect(vi.mocked(loadHandles)).not.toHaveBeenCalled();
    const said = entriesOf("folder-not-opened").slice(before);
    expect(said).toHaveLength(2);
    expect(said[0].detail).toContain(TAB_ROOTS.find((t) => ROOT_KEYS[t] === key) ?? key);
  });

  it("a tab's start shows and scans nothing, also with a folder it showed on 📁 Folders", async () => {
    await rememberTabRoot("svg", new FakeDir("work"));
    setLibraryMode("database");
    const show = vi.fn(), scan = vi.fn();
    for (const tab of TAB_ROOTS) expect(await bootTabRoot(tab, { show, scan }, true)).toBeNull();
    expect([show.mock.calls, scan.mock.calls]).toEqual([[], []]);
    expect(vi.mocked(loadHandles)).not.toHaveBeenCalled();
  });

  it("on 📁 Folders every folder is there again", async () => {
    setLibraryMode("database");
    await storedRoot(ROOT_KEYS.svg);
    setLibraryMode("folder");
    for (const key of keys) expect((await storedRoot(key))?.name).toBe(key);
    const work = new FakeDir("work");
    await rememberTabRoot("svg", work);
    const show = vi.fn();
    await bootTabRoot("svg", { show, scan: () => undefined }, true);
    expect(show).toHaveBeenCalledWith(work);
  });
});
