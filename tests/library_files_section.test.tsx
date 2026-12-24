// @vitest-environment happy-dom
// library_files_section.test.tsx — ⚙ Databases says which folders' JSON files are kept, and puts lost ones back
// (2026-12-24, ui/LibraryFilesSection.tsx, state/keptfolders.ts; docs/current/sor/state-files.md).
import "fake-indexeddb/auto";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { lookupRootPath, persistRootPath } from "../src/lib/rootstore";
import { attachDatabase } from "../src/state/dbattach";
import { detachDatabase } from "../src/state/dbstate";
import { forgetKeptFolders } from "../src/state/keptfolders";
import LibraryFilesSection from "../src/ui/LibraryFilesSection";
import { FakeDir } from "./helpers/fakefs";
import { waitUntil } from "./helpers/quiet";
import { startStateHelper, type StateHelper } from "./helpers/statedb";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let helper: StateHelper, dir: string, ui: Root;
const q = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const file = () => path.join(dir, "apple", "apple.svg.json");
beforeEach(() => {
  localStorage.clear(); document.body.replaceChildren(); forgetKeptFolders();
  helper = startStateHelper();
  dir = mkdtempSync(path.join(tmpdir(), "state-section-"));
  mkdirSync(path.join(dir, "apple")); writeFileSync(file(), "{}");
  ui = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(async () => { await act(async () => { ui.unmount(); }); detachDatabase(); await helper.close(); vi.unstubAllGlobals(); rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); });
const show = async () => { await act(async () => { ui.render(<LibraryFilesSection lookMs={30} />); }); };
const kept = () => helper.calls.filter((c) => c.url === "/library/files/keep").map((c) => c.body.root);

it("a folder whose path the app knows is kept, once per page; its line says so", async () => {
  await attachDatabase();
  const handle = new FakeDir("apples");
  await persistRootPath(handle, { path: dir, how: "copied" });
  await lookupRootPath(handle);
  expect(kept()).toEqual([dir]);
  await show();
  await waitUntil(() => /1 file\b/.test(q("library-files-row-0")?.textContent ?? ""), "it was looked through");
  expect(q("library-files-row-0")!.textContent).toContain(dir);
  expect(q("library-files-restore-0")).toBeNull();
});

it("lost files are put back with one click, and it says how many", async () => {
  await attachDatabase();
  await helper.post("/library/files/keep", { root: dir });
  await show();
  await waitUntil(() => /1 file\b/.test(q("library-files-row-0")?.textContent ?? ""), "kept");
  rmSync(file());
  await waitUntil(() => q("library-files-restore-0") !== null, "it is missed");
  await act(async () => { q("library-files-restore-0")!.click(); });
  await waitUntil(() => /1 file was put back/.test(q("library-files-note")?.textContent ?? ""), "said");
  expect(existsSync(file())).toBe(true);
});

it("without the database nothing is asked, and nothing is shown", async () => {
  await persistRootPath(new FakeDir("apples"), { path: dir, how: "copied" });
  await show();
  expect(kept()).toEqual([]);
  expect(q("library-files")).toBeNull();
});
