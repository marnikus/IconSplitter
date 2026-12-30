// @vitest-environment happy-dom
// library_mode.test.tsx — the app side of the library database (2026-12-18,
// docs/current/sor/library-db.md): the client that talks to the helper, the
// global Folders / Database switch in the top bar, and what an import sends.
// The folder method stays the default and keeps working; the database is the
// second option, usable only while the helper answers with a database.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { iconSvgs, libraryStatus, listIcons, putIcons } from "../src/lib/library/client";
import { libraryIconOf, importBatches, IMPORT_BATCH } from "../src/lib/library/importplan";
import { onLibraryChanged } from "../src/library/approvalsync";
import { LIBRARY_MODE_KEY, libraryMode, setLibraryMode } from "../src/state/librarymode";
import LibraryModeSwitch from "../src/ui/LibraryModeSwitch";
import type { BuilderIconAsset } from "../src/lib/svgBuilder/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';
type Call = { url: string; method: string; body: unknown };
let calls: Call[] = [];
/** A helper that answers `routes[path]`; anything else is a 404; `down` = it does not answer at all. */
function helper(routes: Record<string, unknown>, down = false): void {
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (down) throw new TypeError("Failed to fetch");
    const at = new URL(url).pathname;
    calls.push({ url: at, method: init?.method ?? "GET", body: init?.body === undefined ? null : JSON.parse(String(init.body)) });
    const hit = routes[at];
    return hit === undefined ? new Response(JSON.stringify({ reason: "not found" }), { status: 404 }) : new Response(JSON.stringify(hit), { status: 200 });
  }));
}
const STATUS = { ok: true, available: true, path: "C:\\Users\\me\\IconSplitter\\library.sqlite", schema: 1, counts: { icons: 1280, templates: 12, artboards: 611, usage: 40 } };

beforeEach(() => { localStorage.clear(); });
afterEach(() => { vi.unstubAllGlobals(); });

describe("the library client", () => {
  it("reads the status; a helper that is down or has no database is an answer, never a throw", async () => {
    helper({ "/library/status": STATUS });
    expect(await libraryStatus()).toMatchObject({ available: true, counts: { icons: 1280 } });
    helper({ "/library/status": { ok: true, available: false, reason: "this Node.js has no built-in SQLite" } });
    expect(await libraryStatus()).toEqual({ available: false, reason: "this Node.js has no built-in SQLite" });
    helper({}, true);
    expect((await libraryStatus()).available).toBe(false);
    expect((await libraryStatus()).reason).toMatch(/helper is not running/);
    helper({});
    expect((await libraryStatus()).reason).toMatch(/older|restart/i); // a helper from before the database
  });

  it("puts, lists and fetches SVG code; a refusal carries the helper's reason", async () => {
    helper({ "/library/icons/put": { ok: true, saved: 1 }, "/library/icons/list": { ok: true, icons: [{ id: "a" }] }, "/library/icons/svg": { ok: true, svgs: { a: SVG } } });
    expect(await putIcons([{ id: "a", svg: SVG } as never])).toEqual({ ok: true, value: { saved: 1 } });
    expect(calls[0]).toMatchObject({ url: "/library/icons/put", method: "POST", body: { icons: [{ id: "a", svg: SVG }] } });
    expect(await listIcons()).toMatchObject({ ok: true, value: { icons: [{ id: "a" }] } });
    expect(await iconSvgs(["a"])).toMatchObject({ ok: true, value: { svgs: { a: SVG } } });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ reason: "icon z: its SVG code is missing" }), { status: 400 })));
    expect(await putIcons([])).toEqual({ ok: false, reason: "icon z: its SVG code is missing" });
  });
});

describe("what an import sends", () => {
  const asset: BuilderIconAsset = {
    id: "pair_1", base: "apple", suffix: "", label: "Apple", category: "food", tags: ["fruit", "red"], svgPath: "food/apple_AI.svg", svgName: "apple_AI.svg",
    version: 2, fingerprint: "24:3400", metaPath: "food/apple_AI.svg.json", approved: true, title: "Apple icon", description: "A red apple.", keywords: ["fruit"], name: "Apple",
  };
  it("one icon carries its SVG, its words, its documents and where it came from", () => {
    const icon = libraryIconOf(asset, { svg: SVG, folder: "F:\\icons", root: "my_icons", pair: { id: "pair_1" }, exportRecord: null, index: null,
      usage: { v: 1, id: "pair_1", svgPath: asset.svgPath, used: 1, last: "2026-12-01T00:00:00.000Z", history: [{ at: "2026-12-01T00:00:00.000Z", artboard: "art-1" }] } });
    expect(icon).toMatchObject({ id: "pair_1", name: "apple_AI", label: "Apple", category: "food", svg: SVG, version: 2, fingerprint: "24:3400",
      title: "Apple icon", description: "A red apple.", tags: ["fruit"], sourceRoot: "my_icons", sourcePath: "food/apple_AI.svg",
      pair: { id: "pair_1" }, usage: [{ artboardId: "art-1", at: "2026-12-01T00:00:00.000Z" }] });
  });
  it("a library is sent in batches", () => {
    const many = Array.from({ length: IMPORT_BATCH * 2 + 3 }, (_, k) => k);
    expect(importBatches(many).map((b) => b.length)).toEqual([IMPORT_BATCH, IMPORT_BATCH, 3]);
    expect(importBatches([])).toEqual([]);
  });
});

describe("the Folders / Database switch", () => {
  let host: HTMLDivElement;
  let ui: Root;
  const q = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const click = async (id: string) => { await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
  beforeEach(async () => { host = document.createElement("div"); document.body.append(host); ui = createRoot(host); });
  afterEach(() => { act(() => ui.unmount()); host.remove(); });

  it("starts on Folders; Database turns on only when the helper has one, and says what it holds", async () => {
    helper({ "/library/status": STATUS });
    await act(async () => { ui.render(<LibraryModeSwitch />); });
    expect(libraryMode()).toBe("folder");
    expect(q("library-mode-folder")!.getAttribute("aria-pressed")).toBe("true");
    await click("library-mode-database");
    expect(libraryMode()).toBe("database");
    expect(localStorage.getItem(LIBRARY_MODE_KEY)).toBe("database");
    expect(q("library-mode-database")!.getAttribute("aria-pressed")).toBe("true");
    expect(q("library-mode-note")!.textContent).toMatch(/1280 icons · 12 templates · 611 artboards/);
    await click("library-mode-folder");
    expect(libraryMode()).toBe("folder");
  });

  it("stays on Folders and says why when the helper is not running", async () => {
    helper({}, true);
    await act(async () => { ui.render(<LibraryModeSwitch />); });
    await click("library-mode-database");
    expect(libraryMode()).toBe("folder");
    expect(q("library-mode-note")!.textContent).toMatch(/helper is not running/);
  });

  // until 2026-12-28 the app went to 📁 Folders by itself; user: "in DB mode it do not use any folder any more"
  it("a remembered Database choice stays when the database does not answer at start: no folder instead, the reason, and it is asked again", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    setLibraryMode("database");
    helper({ "/library/status": { ok: true, available: false, reason: "the library database could not be opened" } });
    await act(async () => { ui.render(<LibraryModeSwitch />); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(libraryMode()).toBe("database");
    expect(q("library-mode-note")!.textContent).toMatch(/could not be opened.*Nothing else is read instead/);
    const heard = vi.fn(), off = onLibraryChanged(heard);
    const later = async () => { await act(async () => { vi.advanceTimersByTime(5000); await new Promise((r) => setTimeout(r, 0)); }); };
    await later();
    expect(heard).not.toHaveBeenCalled();
    helper({ "/library/status": STATUS });
    await later();
    expect(heard.mock.calls).toEqual([["all"]]); // every tab reads the database now
    expect(q("library-mode-note")!.textContent).toMatch(/1280 icons/);
    await later();
    expect(heard).toHaveBeenCalledTimes(1);
    off(); vi.useRealTimers();
  });

  it("the check at start never turns Database on again after 📁 Folders was chosen meanwhile", async () => {
    setLibraryMode("database");
    let answer: () => void = () => undefined;
    const late = new Promise<void>((r) => { answer = r; });
    vi.stubGlobal("fetch", vi.fn(async () => { await late; return new Response(JSON.stringify(STATUS), { status: 200 }); }));
    await act(async () => { ui.render(<LibraryModeSwitch />); });
    await act(async () => { setLibraryMode("folder"); });
    await act(async () => { answer(); await new Promise((r) => setTimeout(r, 0)); });
    expect(libraryMode()).toBe("folder");
    expect(q("library-mode-note")).toBeNull();
  });
});
