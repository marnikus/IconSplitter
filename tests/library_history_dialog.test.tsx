// @vitest-environment happy-dom
// library_history_dialog.test.tsx — the database's change history on screen
// (2026-12-18, user: "Yes, want it"; docs/current/sor/library-db.md "History").
// In Database mode a "🕘 History" button beside the switch opens the journal:
// one line per change, newest first — when, what kind of item, its name, what
// happened — each with Revert, which puts that one item back to how it was
// before that change. The revert shows up as a new line (so it can be reverted
// too), the list reloads and the open tabs are told the database changed.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onLibraryChanged } from "../src/library/approvalsync";
import { setLibraryMode } from "../src/state/librarymode";
import LibraryModeSwitch from "../src/ui/LibraryModeSwitch";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Change = { seq: number; at: string; kind: string; id: string; name: string; op: string };
let changes: Change[] = [];
let reverts: number[] = [];
let refuse = false;
function helper(): void {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const at = new URL(url).pathname;
    const body = init?.body === undefined ? {} : JSON.parse(String(init.body)) as { seq?: number };
    if (at === "/library/status") return new Response(JSON.stringify({ ok: true, available: true, path: "x.sqlite", schema: 4, counts: { icons: 2, templates: 1, artboards: 1, usage: 0, packages: 0 } }), { status: 200 });
    if (at === "/library/changes/list") return new Response(JSON.stringify({ ok: true, changes }), { status: 200 });
    if (at === "/library/changes/revert") {
      if (refuse) return new Response(JSON.stringify({ reason: "that change is not in the journal (any more)" }), { status: 400 });
      reverts.push(body.seq ?? -1);
      const was = changes.find((c) => c.seq === body.seq)!;
      changes = [{ seq: changes[0].seq + 1, at: "2026-12-18T15:00:00.000Z", kind: was.kind, id: was.id, name: was.name, op: was.op === "removed" ? "added" : "changed" }, ...changes];
      return new Response(JSON.stringify({ ok: true, kind: was.kind, id: was.id }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: true, documents: {} }), { status: 200 });
  }));
}

let host: HTMLDivElement;
let ui: Root;
const q = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => q(id)?.textContent ?? "";
const tick = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const click = async (id: string) => { await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); await tick(); };

beforeEach(async () => {
  localStorage.clear();
  reverts = [];
  refuse = false;
  changes = [
    { seq: 3, at: "2026-12-18T14:02:00.000Z", kind: "artboard", id: "art-7", name: "Plain grid — #7", op: "changed" },
    { seq: 2, at: "2026-12-18T13:58:00.000Z", kind: "icon", id: "pair_1", name: "Apple", op: "removed" },
    { seq: 1, at: "2026-12-18T13:40:00.000Z", kind: "template", id: "tpl-1", name: "Side banner", op: "added" },
  ];
  helper();
  host = document.createElement("div");
  document.body.append(host);
  ui = createRoot(host);
});
afterEach(() => { act(() => ui.unmount()); host.remove(); vi.unstubAllGlobals(); });

describe("the database history window", () => {
  it("is offered only on Database", async () => {
    await act(async () => { ui.render(<LibraryModeSwitch />); });
    expect(q("library-history-open")).toBeNull();
    await click("library-mode-database");
    expect(q("library-history-open")).not.toBeNull();
  });

  it("lists the changes newest first, in plain words", async () => {
    setLibraryMode("database");
    await act(async () => { ui.render(<LibraryModeSwitch />); });
    await tick();
    await click("library-history-open");
    const rows = [...document.querySelectorAll('[data-testid^="library-change-row-"]')].map((el) => el.textContent ?? "");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatch(/Artboard.*Plain grid — #7.*changed/);
    expect(rows[1]).toMatch(/Icon.*Apple.*removed/);
    expect(rows[2]).toMatch(/Template.*Side banner.*added/);
    await click("library-history-close");
    expect(q("library-history")).toBeNull();
  });

  it("Revert puts one item back, shows the new line, says so and tells the open tabs", async () => {
    setLibraryMode("database");
    const told = vi.fn();
    const off = onLibraryChanged(told);
    await act(async () => { ui.render(<LibraryModeSwitch />); });
    await tick();
    await click("library-history-open");
    await click("library-change-revert-2");
    off();
    expect(reverts).toEqual([2]);
    expect(text("library-history-note")).toMatch(/Apple.*put back/);
    expect(document.querySelectorAll('[data-testid^="library-change-row-"]')).toHaveLength(4);
    expect(text("library-change-row-4")).toMatch(/Icon.*Apple.*added/);
    expect(told).toHaveBeenCalled();
  });

  it("a revert the database refuses is said, and nothing is claimed", async () => {
    setLibraryMode("database");
    refuse = true;
    await act(async () => { ui.render(<LibraryModeSwitch />); });
    await tick();
    await click("library-history-open");
    await click("library-change-revert-3");
    expect(text("library-history-note")).toMatch(/not in the journal/);
    expect(q("library-history-note")!.className).toMatch(/is-error/);
  });

  it("an empty history says so", async () => {
    setLibraryMode("database");
    changes = [];
    await act(async () => { ui.render(<LibraryModeSwitch />); });
    await tick();
    await click("library-history-open");
    expect(text("library-history-empty")).toMatch(/No changes/);
  });
});
