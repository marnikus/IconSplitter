// @vitest-environment happy-dom
// library_package_notes.test.ts — what the rows know about the finished files in the library database (2026-12-25,
// src/library/packagenotes.ts). One question when a tab is opened, then only the ids that were just saved.
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { announceLibraryChanged } from "../src/library/approvalsync";
import { onPackagesArrived, packagesSaved, refreshPackages, resetPackageNotes, savedPackageOf, saveWorkOf, setSaveWork } from "../src/library/packagenotes";
import { usePackageNotes } from "../src/library/usePackageNotes";
import { settle, waitUntil } from "./helpers/quiet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Brief = Record<string, unknown>;
const brief = (settings: string, at = "2026-12-25T10:00:00.000Z"): Brief => ({ at, name: "n", eps: true, source: { svgPath: "a.svg", version: 1, fingerprint: "sha256:1" }, settings, metadata: null, sheetState: null });
let db: Record<string, Brief>, asked: Array<string[] | null>, answer: number, slow: Promise<void> | null;
beforeEach(() => {
  resetPackageNotes(); db = {}; asked = []; answer = 200; slow = null;
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    const ids = (JSON.parse(String(init?.body ?? "{}")) as { ids?: string[] }).ids ?? null;
    asked.push(ids);
    const now = JSON.stringify({ ok: true, packages: ids === null ? db : Object.fromEntries(ids.filter((id) => db[id]).map((id) => [id, db[id]])) });
    if (slow !== null && ids === null) await slow;
    return answer === 200 ? new Response(now) : new Response(JSON.stringify({ reason: "no" }), { status: answer });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("what the rows know about the database's packages", () => {
  it("nothing is said before the database answered; then: has it, or has it not", async () => {
    db = { apple: brief("s1") };
    expect(savedPackageOf("apple")).toBeUndefined();
    await refreshPackages();
    expect(savedPackageOf("apple")).toMatchObject({ settings: "s1", source: { version: 1 } });
    expect(savedPackageOf("bread")).toBeNull();
    const before = savedPackageOf("apple");
    await refreshPackages();
    expect(savedPackageOf("apple")).toBe(before); // unchanged: its row is not drawn again
    answer = 404;
    await refreshPackages();
    expect(savedPackageOf("apple")).toBeUndefined();
  });

  it("an approved or declined icon is no reason to ask; another database, an import or a revert is", async () => {
    const Tab = () => { usePackageNotes(true); return null; }, ui = createRoot(document.createElement("div"));
    await act(async () => ui.render(createElement(Tab)));
    await act(async () => { announceLibraryChanged({ saved: ["apple"], removed: ["bread"] }); });
    expect(asked).toEqual([null]);
    await act(async () => { announceLibraryChanged(); });
    expect(asked).toEqual([null, null]);
    act(() => ui.unmount());
  });

  it("after saves only those ids are asked for, together", async () => {
    await refreshPackages();
    db = { apple: brief("s1"), bread: brief("s1") };
    packagesSaved(["apple"]); packagesSaved(["bread"]);
    await waitUntil(() => savedPackageOf("bread") !== null, "the saved ones are known");
    expect(savedPackageOf("apple")).not.toBeNull();
    expect(asked).toEqual([null, ["apple", "bread"]]);
    db = {};
    packagesSaved(["apple"]);
    await waitUntil(() => savedPackageOf("apple") === null, "a removed one is out again");
  });

  it("a full answer that was asked for before a save does not take that save back", async () => {
    await refreshPackages();
    let go: () => void = () => undefined;
    slow = new Promise<void>((r) => { go = r; });
    const full = refreshPackages();
    db = { apple: brief("s1") };
    packagesSaved(["apple"]);
    await waitUntil(() => savedPackageOf("apple") !== null, "saved");
    go();
    await full;
    expect(savedPackageOf("apple")).not.toBeNull();
  });

  it("\"Saving…\" stays until the database's own answer is there; a failure stays until the next try", async () => {
    await refreshPackages();
    setSaveWork("apple", { busy: true, failed: null });
    expect(saveWorkOf("apple")).toEqual({ busy: true, failed: null });
    db = { apple: brief("s1") };
    packagesSaved(["apple"]);
    expect(saveWorkOf("apple")?.busy).toBe(true);
    await waitUntil(() => saveWorkOf("apple") === null, "no longer saving");
    expect(savedPackageOf("apple")).not.toBeNull();
    setSaveWork("bread", { busy: false, failed: "the disk is full" });
    packagesSaved(["apple"]);
    await settle(400);
    expect(saveWorkOf("bread")?.failed).toBe("the disk is full");
  });

  it("the Upload tab is told once, when no more packages arrive", async () => {
    const heard = vi.fn();
    const off = onPackagesArrived(heard);
    packagesSaved(["apple"]);
    await settle(400);
    packagesSaved(["bread"]);
    await waitUntil(() => heard.mock.calls.length > 0, "told");
    await settle(2000);
    expect(heard).toHaveBeenCalledTimes(1);
    off();
  });
});
