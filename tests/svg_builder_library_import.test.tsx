// @vitest-environment happy-dom
// svg_builder_library_import.test.tsx — "🗄 Import approved to database" in the
// SVG builder (2026-12-18, docs/current/sor/library-db.md; user: "import all
// approved icons and sheets and templates"). Every approved icon of the scanned
// folder goes to the helper's database with its SVG code and its whole pair
// document, then the templates and the artboards — the folder stays as it is.
// A helper without a database is said, and nothing is sent.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { resetAppStore } from "../src/state/appstore";
import { serializePairMeta } from "../src/lib/pairmeta";
import { BUILDER_TEMPLATES_KEY } from "../src/svgBuilder/templatestore";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { pairFile } from "./helpers/pairfile";
import { svgVersion } from "./helpers/svgpair";
import { settle, waitUntil } from "./helpers/quiet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("../src/batch/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/batch/store")>();
  return { ...actual, saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) };
});

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';
const STEMS = ["apple", "bread", "cake"];

function library(): FakeDir {
  const root = new FakeDir("my_icons"), dir = new FakeDir("icons");
  root.children.set("icons", dir);
  for (const stem of STEMS) {
    const meta = serializePairMeta(pairFile("icons", `${stem}_AI.png`, { versions: [svgVersion(`icons/${stem}_AI.svg`, { version: 1, review: "approved" })] }));
    dir.children.set(`${stem}_AI.png`, new FakeFile(`${stem}_AI.png`, 20, 3100, "ai"));
    dir.children.set(`${stem}_AI.svg`, new FakeFile(`${stem}_AI.svg`, SVG.length, 3400, SVG));
    dir.children.set(`${stem}_AI.svg.json`, new FakeFile(`${stem}_AI.svg.json`, meta.length, 3500, meta));
  }
  return root;
}

type Call = { path: string; body: Record<string, unknown> };
let calls: Call[] = [];
function helper(available: boolean): void {
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const at = new URL(url).pathname;
    if (!at.startsWith("/library/")) return new Response(JSON.stringify({ data: [] }), { status: 200 });
    const body = init?.body === undefined ? {} : JSON.parse(String(init.body)) as Record<string, unknown>;
    calls.push({ path: at, body });
    if (at === "/library/status") return new Response(JSON.stringify(available ? { ok: true, available: true, path: "x.sqlite", schema: 1, counts: { icons: 0, templates: 0, artboards: 0, usage: 0 } } : { ok: true, available: false, reason: "this Node.js has no built-in SQLite" }), { status: 200 });
    if (at.endsWith("/list")) return new Response(JSON.stringify({ ok: true, templates: [], artboards: [] }), { status: 200 });
    const n = Array.isArray(body.icons) ? body.icons.length : Array.isArray(body.items) ? body.items.length : 0;
    return new Response(JSON.stringify({ ok: true, saved: n }), { status: 200 });
  }));
}

let host: HTMLDivElement;
let ui: Root;
const q = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => q(id)?.textContent ?? "";
const click = async (id: string) => {
  await waitUntil(() => q(id) !== null, `element ${id}`);
  await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await settle(0);
};

async function openBuilder(): Promise<void> {
  const root = library();
  (window as unknown as { showDirectoryPicker: () => Promise<FakeDir> }).showDirectoryPicker = async () => root;
  host = document.createElement("div");
  document.body.appendChild(host);
  ui = createRoot(host);
  act(() => { ui.render(<Workbench />); });
  await click("tab-svg-builder");
  await click("builder-open-folder");
  await waitUntil(() => text("builder-library-count") === String(STEMS.length), "library scanned");
  await waitUntil(() => q("builder-artboard") !== null, "sheet composed");
}

beforeEach(() => { localStorage.clear(); resetAppStore(); });
afterEach(() => {
  act(() => ui.unmount());
  host.remove();
  delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  vi.unstubAllGlobals();
});

describe("Import approved to database", () => {
  it("sends every approved icon whole, then the templates and the artboards, and says what was saved", async () => {
    helper(true);
    await openBuilder();
    await click("builder-template-save");
    const [tpl] = JSON.parse(localStorage.getItem(BUILDER_TEMPLATES_KEY) ?? "[]") as Array<{ id: string }>;
    await click(`builder-template-add-artboard-${tpl.id}`);
    calls = [];
    await click("builder-import-library");
    await waitUntil(() => calls.some((c) => c.path === "/library/artboards/put"), "everything was sent");
    const icons = calls.filter((c) => c.path === "/library/icons/put").flatMap((c) => c.body.icons as Array<Record<string, unknown>>);
    expect(icons.map((i) => i.name).sort()).toEqual(STEMS.map((s) => `${s}_AI`));
    expect(icons.every((i) => i.svg === SVG && i.sourceRoot === "my_icons" && typeof i.sourcePath === "string")).toBe(true);
    expect(icons.every((i) => (i.pair as { pair?: { id?: string } } | null)?.pair?.id === i.id)).toBe(true); // the whole pair document travels with it
    expect(icons.every((i) => i.style === "base")).toBe(true);
    const templates = calls.find((c) => c.path === "/library/templates/put")!.body.items as Array<{ id: string; json: { id: string } }>;
    expect(templates.map((t) => [t.id, t.json.id])).toEqual([[tpl.id, tpl.id]]);
    const artboards = calls.find((c) => c.path === "/library/artboards/put")!.body.items as Array<{ templateId: string }>;
    expect(artboards).toHaveLength(1);
    expect(artboards[0].templateId).toBe(tpl.id);
    await waitUntil(() => /3 icons, 1 template, 1 artboard/.test(text("builder-toast")), "the result is said");
  });

  it("says why and sends nothing when the helper has no database", async () => {
    helper(false);
    await openBuilder();
    await click("builder-import-library");
    await waitUntil(() => /Database not available/.test(text("builder-toast")), "the reason is said");
    expect(text("builder-toast")).toMatch(/no built-in SQLite/);
    const questions = ["/library/status", "/library/packages/saved"]; // the artboard rows only ask what is there (2026-12-25)
    expect(calls.filter((c) => !questions.includes(c.path))).toEqual([]);
  });
});
