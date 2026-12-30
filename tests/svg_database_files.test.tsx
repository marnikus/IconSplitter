// @vitest-environment happy-dom
// svg_database_files.test.tsx — Generate SVG on 🗄 Database with every SVG version and AI picture of an icon in the database
// (2026-12-30, docs/current/sor/library-db-icon-files.md): a save brings the icon's files along, ⇪ Import versions + AI sources
// takes them for the listed icons with the progress bar, and the rows show the AI source and the earlier versions from the
// database alone. The helper's real database answers; the files are in a real folder.
import "fake-indexeddb/auto";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readTextAt } from "../src/lib/fs";
import { importFilesOf } from "../src/library/importfiles";
import { databaseRoot, readDatabaseIcons, resetDatabaseRoot } from "../src/library/svgroot";
import { resetAppStore } from "../src/state/appstore";
import { setLibraryMode } from "../src/state/librarymode";
import { svgDownloadItems } from "../src/svg/download/downloadrows";
import { toRow } from "../src/svg/rowmodel";
import Workbench from "../src/ui/Workbench";
import { settle, waitUntil } from "./helpers/quiet";
import { drawing, realLibrary, savedIcon, type RealLibrary } from "./helpers/reallibrary";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("../src/batch/store", async (importOriginal) => ({ ...await importOriginal<typeof import("../src/batch/store")>(), saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) }));

const DIR = "2026-11/fruit";
const PNG = (n: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, n, n]);
let db: RealLibrary, folder: string;

/** The icon's folder as the app left it: its versions and pictures in `_split_output`, its record naming them from above it. */
function filesOf(id: string): string {
  const root = mkdtempSync(path.join(tmpdir(), "svg-db-files-")), at = path.join(root, "_split_output", DIR);
  mkdirSync(at, { recursive: true });
  for (const n of [1, 2, 3]) writeFileSync(path.join(at, `${id}_0B_v${n}.svg`), drawing(n));
  writeFileSync(path.join(at, `${id}_0B.png`), PNG(1));
  writeFileSync(path.join(at, `${id}_0B_v2.png`), PNG(2));
  return root;
}

function iconWithPictures(id: string): Record<string, unknown> {
  const icon = savedIcon(id, { version: 3, folder }), pair = icon.pair as Record<string, unknown>;
  const asset = { ...(icon.asset as Record<string, unknown>), aiPath: `${DIR}/${id}_0B.png` }; // as the user's icons have it
  return { ...icon, asset, pair: { ...pair, imageVersions: [{ version: 2, file: `_split_output/${DIR}/${id}_0B_v2.png`, status: "done" }], imagePreferred: 2 } };
}

const pairsOf = (id: string) => db.post<{ pairs: Record<string, { pictures?: string[] }> }>("/library/icons/pairs", { ids: [id] });

/** The save brings the icon's files along by itself, after its answer: waits for it. */
async function imported(id: string, pictures: number): Promise<void> {
  for (let tries = 0; tries < 200; tries += 1) {
    if (((await pairsOf(id)).pairs[id]?.pictures?.length ?? 0) === pictures) return;
    await new Promise((done) => setTimeout(done, 10));
  }
  throw new Error("the save did not bring the files along");
}

beforeEach(async () => {
  localStorage.clear(); resetAppStore(); resetDatabaseRoot();
  db = await realLibrary();
  folder = filesOf("apple");
  await db.post("/library/icons/put", { icons: [iconWithPictures("apple")] });
  await imported("apple", 2);
  vi.stubGlobal("fetch", vi.fn(db.fetch));
  setLibraryMode("database");
});
afterEach(() => { vi.unstubAllGlobals(); db.close(); rmSync(folder, { recursive: true, force: true }); });

describe("an icon whose files are in the database", () => {
  it("offers every version it had and its AI pictures, read from the database", async () => {
    const got = await readDatabaseIcons();
    if (!got.ok) throw new Error(got.reason);
    const apple = got.found.metas.get("apple")!;
    expect(apple.versions.map((v) => v.version)).toEqual([1, 2, 3]);
    for (const v of apple.versions) expect(await readTextAt(databaseRoot(), v.svgPath)).toBe(drawing(v.version));
    expect(apple.ai.relPath).toBe(`${DIR}/apple_0B.png`);
    expect([apple.imageVersions.map((v) => v.version), apple.imagePreferred]).toEqual([[2], 2]);
    const picture = await (await (await databaseRoot().getDirectoryHandle("_split_output")).getDirectoryHandle("2026-11")).getDirectoryHandle("fruit");
    expect(new Uint8Array(await (await (await picture.getFileHandle("apple_0B_v2.png")).getFile()).arrayBuffer())).toEqual(PNG(2));
  });
});

describe("Download on 🗄 Database", () => {
  it("hands over the AI source picture when the database has it, none when it has not", async () => {
    const got = await readDatabaseIcons();
    if (!got.ok) throw new Error(got.reason);
    const row = toRow(got.found.sources[0], got.found.metas.get("apple") ?? null, false);
    expect(svgDownloadItems([row], ["apple"])[0].ai).toBe(`_split_output/${DIR}/apple_0B_v2.png`); // the chosen regenerated one
    const bare = { ...row, meta: { ...row.meta!, ai: { ...row.meta!.ai, relPath: "" } } };
    expect(svgDownloadItems([bare], ["apple"])[0].ai).toBeNull();
  });
});

describe("importing the listed icons' files", () => {
  it("goes a batch at a time, says what it took, stops at Cancel and at a refusal", async () => {
    const steps: number[] = [], ids = Array.from({ length: 25 }, (_, i) => `i${i}`);
    const ask = vi.fn(async (batch: readonly string[]) => ({ ok: true as const, value: { icons: batch.length, notInDatabase: 0, drawings: 1, pictures: 2, kept: 0, missing: 0 } }));
    const run = await importFilesOf(ids, { signal: new AbortController().signal, onBatch: (r) => steps.push(r.done), ask });
    expect([steps, run.sum.drawings, run.sum.pictures]).toEqual([[10, 20, 25], 3, 6]);
    const stop = new AbortController();
    expect(await importFilesOf(ids, { signal: stop.signal, onBatch: () => stop.abort(), ask })).toMatchObject({ done: 10, cancelled: true });
    const refused = vi.fn(async () => ({ ok: false as const, reason: "the helper is not running" }));
    expect(await importFilesOf(ids, { signal: new AbortController().signal, onBatch: () => undefined, ask: refused })).toMatchObject({ done: 0, error: "the helper is not running" });
  });
});

describe("the list on the screen", () => {
  let host: HTMLDivElement, ui: Root;
  const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const click = async (id: string) => { await waitUntil(() => q(id) !== null, `element ${id}`); await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); await settle(0); };
  beforeEach(async () => { host = document.createElement("div"); document.body.append(host); ui = createRoot(host); });
  afterEach(async () => { await act(async () => { ui.unmount(); }); host.remove(); });

  it("shows the AI source beside the drawing; ⇪ Import takes a changed file again and the bar stays with the outcome", async () => {
    await act(async () => { ui.render(<Workbench />); }); await click("tab-generate-svg");
    await waitUntil(() => q("svg-ai-apple") !== null, "the AI source side");
    const changed = path.join(folder, "_split_output", DIR, "apple_0B_v2.svg");
    writeFileSync(changed, drawing(22));
    utimesSync(changed, new Date(), new Date(Date.now() + 5000));
    await click("svg-import-files");
    await waitUntil(() => /1 SVG versions and 0 AI pictures taken/.test(host.ownerDocument.body.textContent ?? ""), "the outcome");
    expect(host.ownerDocument.body.textContent).toMatch(/3 already in the database/);
  });
});
