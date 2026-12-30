// @vitest-environment happy-dom
// svg_database_variants.test.tsx — the previews of Generate SVG on 🗄 Database do what they do on 📁 Folders (2026-12-30,
// docs/current/sor/library-db-icon-parts.md; user: "after import I expected to see exactly the same previews with selecting
// variants, the same functionality but inside the DB"): another AI source is chosen, 🗑 takes a version out, 📋 Paste writes
// over what the preview shows, a style row has its Base · Stroke preview. The helper's real database answers; the folder the
// files came from is deleted before anything is clicked.
import "fake-indexeddb/auto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { iconPicture } from "../src/lib/library/iconhistory";
import { resetDatabaseRoot } from "../src/library/svgroot";
import { resetAppStore } from "../src/state/appstore";
import { setLibraryMode } from "../src/state/librarymode";
import Workbench from "../src/ui/Workbench";
import { settle, waitUntil } from "./helpers/quiet";
import { drawing, realLibrary, savedIcon, type RealLibrary } from "./helpers/reallibrary";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("../src/batch/store", async (importOriginal) => ({ ...await importOriginal<typeof import("../src/batch/store")>(), saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) }));

const DIR = "2026-11/fruit", V2 = `_split_output/${DIR}/apple_0B_v2.png`;
const PNG = (n: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, n]);
let db: RealLibrary, folder: string, host: HTMLDivElement, ui: Root;
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const click = async (id: string) => { await waitUntil(() => q(id) !== null, `element ${id}`); await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); await settle(0); };
const active = (id: string) => q(id)?.getAttribute("data-active") === "true";
const pairOf = async (id: string) => (await db.post<{ pairs: Record<string, { pair: { imagePreferred: number | null }; earlier: number[]; pictures?: string[] }> }>("/library/icons/pairs", { ids: [id] })).pairs[id];
const svgOf = async (id: string) => (await db.post<{ svgs: Record<string, string> }>("/library/icons/svg", { ids: [id] })).svgs[id];
const pictureOf = async (id: string, at: string) => [...Buffer.from((await db.post<{ base64: string }>("/library/icons/picture", { id, path: at })).base64, "base64")];
async function until(ask: () => Promise<boolean>, what: string): Promise<void> {
  for (const end = Date.now() + 8000; Date.now() < end;) { if (await ask()) return; await settle(20); }
  throw new Error(`never: ${what} · ${document.querySelector('[data-testid="svg-toast"]')?.textContent ?? ""}`);
}

function writeFiles(): string {
  const root = mkdtempSync(path.join(tmpdir(), "svg-db-variants-")), at = path.join(root, "_split_output", DIR);
  mkdirSync(at, { recursive: true });
  for (const n of [1, 2, 3]) writeFileSync(path.join(at, `apple_0B_v${n}.svg`), drawing(n));
  for (const [name, n] of [["apple_0B.png", 1], ["apple_0B_v2.png", 2], ["wiggle.png", 5]] as const) writeFileSync(path.join(at, name), PNG(n));
  return root;
}
function icon(id: string, ai: string, over: { version: number; images?: unknown[] }): Record<string, unknown> {
  const made = savedIcon(id, { version: over.version, folder }), pair = made.pair as { ai: object };
  return { ...made, asset: { ...(made.asset as object), aiPath: `${DIR}/${ai}` }, pair: { ...pair, ai: { ...pair.ai, relPath: `${DIR}/${ai}`, name: ai }, imageVersions: over.images ?? [], imagePreferred: over.images === undefined ? null : 2 } };
}
const undo = () => click("hist-undo"), redo = () => click("hist-redo");

beforeEach(async () => {
  localStorage.clear(); resetAppStore(); resetDatabaseRoot();
  db = await realLibrary();
  folder = writeFiles();
  await db.post("/library/icons/put", { icons: [icon("apple", "apple_0B.png", { version: 3, images: [{ version: 2, file: V2, status: "done" }] }), icon("apple~wiggle", "wiggle.png", { version: 1 })] });
  await until(async () => ((await pairOf("apple")).pictures?.length ?? 0) === 2 && ((await pairOf("apple~wiggle")).pictures?.length ?? 0) === 1, "the files are taken along");
  rmSync(folder, { recursive: true, force: true });
  vi.stubGlobal("fetch", vi.fn(db.fetch));
  setLibraryMode("database");
  host = document.createElement("div"); document.body.append(host); ui = createRoot(host);
  await act(async () => { ui.render(<Workbench />); });
  await click("tab-generate-svg");
  await waitUntil(() => q("svg-ai-chip-apple-2") !== null && q("svg-ver-chip-apple-3") !== null, "the variants");
});
afterEach(async () => { await act(async () => { ui.unmount(); }); host.remove(); vi.unstubAllGlobals(); db.close(); });

describe("the AI source", () => {
  it("another picture is chosen with a click, in the database", async () => {
    expect([active("svg-ai-chip-apple-2"), active("svg-ai-chip-apple-orig")]).toEqual([true, false]);
    await click("svg-ai-chip-apple-orig");
    await until(async () => (await pairOf("apple")).pair.imagePreferred === null, "the choice is saved");
    await waitUntil(() => active("svg-ai-chip-apple-orig"), "the original is marked");
    await click("svg-ai-chip-apple-2");
    await until(async () => (await pairOf("apple")).pair.imagePreferred === 2, "and back");
  });

  it("🗑 takes the chosen picture out: the original takes its place; Undo and Redo", async () => {
    await click("svg-ai-trash-apple");
    await until(async () => (await pairOf("apple")).pictures?.length === 1, "it is out");
    await waitUntil(() => q("svg-ai-chip-apple-2") === null && q("svg-ai-trash-apple") === null, "the row has the original only");
    await undo();
    await waitUntil(() => active("svg-ai-chip-apple-2"), "it is back, and chosen as before");
    await redo();
    await waitUntil(() => q("svg-ai-chip-apple-2") === null, "out again");
  });
});

describe("the SVG versions", () => {
  it("🗑 takes the shown one out: the newest other one is the icon's drawing; Undo brings it back", async () => {
    await click("svg-ver-trash-apple");
    await until(async () => (await svgOf("apple")) === drawing(2), "version 2 took its place");
    await waitUntil(() => q("svg-ver-chip-apple-3") === null && active("svg-ver-chip-apple-2") && q("svg-ver-chip-apple-1") !== null, "the row follows");
    await undo();
    await until(async () => (await svgOf("apple")) === drawing(3), "version 3 again");
    await waitUntil(() => active("svg-ver-chip-apple-3") && q("svg-ver-chip-apple-2") !== null, "with all versions");
  });

  it("the only one stays, and that is said", async () => {
    await click("svg-ver-trash-apple~wiggle");
    await waitUntil(() => /only drawing/.test(document.body.textContent ?? ""), "the reason");
    expect(await svgOf("apple~wiggle")).toBe(drawing(1));
  });
});

describe("📋 Paste", () => {
  const holds = (o: { text?: string; png?: Uint8Array }) => Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
    readText: async () => o.text ?? "", read: async () => (o.png === undefined ? [] : [{ types: ["image/png"], getType: async () => new Blob([o.png as BlobPart], { type: "image/png" }) }]) } });

  it("SVG code becomes the icon's drawing under the same version; Undo has the old one", async () => {
    holds({ text: drawing(8) });
    await click("svg-paste-svg-apple");
    await until(async () => (await svgOf("apple")) === drawing(8), "the pasted drawing is saved");
    await undo();
    await until(async () => (await svgOf("apple")) === drawing(3), "the old drawing");
  });

  it("a picture goes over the AI source shown; Undo and Redo", async () => {
    holds({ png: PNG(77) });
    await click("svg-paste-ai-apple");
    await until(async () => (await pictureOf("apple", V2)).at(-1) === 77, "the pasted picture is saved");
    await undo();
    await until(async () => (await pictureOf("apple", V2)).at(-1) === 2, "the old picture");
    await redo();
    await until(async () => (await pictureOf("apple", V2)).at(-1) === 77, "the pasted one again");
  });

  it("over the Base · Stroke preview of a style row: the base icon's own picture", async () => {
    expect(q("svg-base-ai-apple~wiggle")).not.toBeNull();
    holds({ png: PNG(78) });
    await click("svg-paste-base-apple~wiggle");
    await until(async () => (await pictureOf("apple", V2)).at(-1) === 78, "it is the base icon's");
    expect((await pictureOf("apple~wiggle", `${DIR}/wiggle.png`)).at(-1)).toBe(5);
  });

  it("what is no picture or no drawing is refused with the reason", async () => {
    holds({ text: "hello" });
    await click("svg-paste-svg-apple");
    await waitUntil(() => /not a usable SVG/.test(document.body.textContent ?? ""), "the reason");
    await click("svg-paste-ai-apple");
    await waitUntil(() => /no PNG image/.test(document.body.textContent ?? ""), "the reason");
    expect([await svgOf("apple"), (await pictureOf("apple", V2)).at(-1)]).toEqual([drawing(3), 2]);
  });
});

describe("a style row's Base · Stroke preview", () => {
  it("follows the base icon: another AI source chosen there is shown here", async () => {
    const shows = () => q("svg-base-ai-img-apple~wiggle")?.getAttribute("src") ?? "";
    await waitUntil(() => shows().startsWith("blob:"), "the base picture");
    const was = shows();
    await click("svg-ai-chip-apple-orig");
    await waitUntil(() => shows().startsWith("blob:") && shows() !== was, "the other picture");
  });
});

it("a picture arrives as the file it is, not as text the page has to convert (a row has up to ten)", async () => {
  const spy = vi.spyOn(globalThis, "atob"), got = await iconPicture("apple", V2, "http://localhost");
  expect(got).toMatchObject({ ok: true, value: { type: "image/png" } });
  if (got.ok) expect([...new Uint8Array(await got.value.arrayBuffer())]).toEqual([...PNG(2)]);
  expect(spy).not.toHaveBeenCalled();
  expect(await iconPicture("apple", "no/such.png", "http://localhost")).toMatchObject({ ok: false });
});

it("no tooltip of the previews names a folder", () => {
  const titles = [...document.querySelectorAll('[data-testid^="svg-row-apple"] [title]')].map((e) => e.getAttribute("title")!);
  expect(titles.filter((t) => /folder|\.removed versions|\bfile\b/i.test(t))).toEqual([]);
});
