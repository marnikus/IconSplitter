// @vitest-environment happy-dom
// svg_builder_register_sync.test.tsx — the builder's JSON files edited OUTSIDE the
// app (2026-11-22). 🗂 Register reads back an edited template.json / sheet.json /
// metadata.json into its template or artboard (and the stage follows); the app's
// own copies — older ones, the open artboard's live draft — are never read back,
// because every file the app writes carries its fingerprint. The app keeps the
// artboards' files current (a template save rewrites them), never writes over an
// outside edit, and replaces a differing file from before this version only
// after keeping a copy in `.removed versions`.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { resetAppStore } from "../src/state/appstore";
import { serializePairMeta } from "../src/lib/pairmeta";
import { BUILDER_ARTBOARDS_KEY } from "../src/svgBuilder/artboardstore";
import { BUILDER_TEMPLATES_KEY } from "../src/svgBuilder/templatestore";
import { FILE_SIGS_KEY, resetFileSigs } from "../src/svgBuilder/filesigstore";
import { setIndexRuntime } from "../src/svgBuilder/indexer/runtime";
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
const STEMS = ["apple", "bread", "cake", "donut", "egg", "home", "gear", "bell", "user", "mail", "lock", "star"];

function addPair(root: FakeDir, dir: string, stem: string): void {
  let node = root;
  for (const part of dir.split("/")) {
    const next = node.children.get(part);
    if (next instanceof FakeDir) { node = next; continue; }
    const made = new FakeDir(part); node.children.set(part, made); node = made;
  }
  const meta = serializePairMeta(pairFile(dir, `${stem}_AI.png`, { versions: [svgVersion(`${dir}/${stem}_AI.svg`, { version: 1, review: "approved" })] }));
  node.children.set(`${stem}_AI.png`, new FakeFile(`${stem}_AI.png`, 20, 3100, "ai"));
  node.children.set(`${stem}_AI.svg`, new FakeFile(`${stem}_AI.svg`, SVG.length, 3400, SVG));
  node.children.set(`${stem}_AI.svg.json`, new FakeFile(`${stem}_AI.svg.json`, meta.length, 3500, meta));
}

let host: HTMLDivElement;
let scanned: FakeDir;
let ui: Root;
const q = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => q(id)?.textContent ?? "";
async function click(id: string): Promise<void> {
  const el = q(id);
  if (el === null) throw new Error(`missing ${id}`);
  await act(async () => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await settle(0);
}
async function typeIn(id: string, value: string): Promise<void> {
  const input = q(id) as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => { setter.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
  await act(async () => { input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); input.blur(); });
  await settle(0);
}

interface Saved { id: string; name: string; title?: string; templateId?: string; folder?: string | null; placedIds?: string[]; overrides?: unknown;
  metadata?: { title: string; state: string } | null; config?: { banner: { background: string }; grid: { columns: number } } }
const savedTemplates = () => JSON.parse(localStorage.getItem(BUILDER_TEMPLATES_KEY) ?? "[]") as Saved[];
const savedArtboards = () => JSON.parse(localStorage.getItem(BUILDER_ARTBOARDS_KEY) ?? "[]") as Saved[];
const stageConfig = () => JSON.parse(localStorage.getItem("iconSplitter.svgBuilder.config.v1") ?? "{}") as { banner: { background: string; title: string } };
const dirAt = (path: string) => path.split("/").reduce<FakeDir | undefined>((d, part) => d?.children.get(part) as FakeDir | undefined, scanned);
const fileAt = (path: string) => dirAt(path.slice(0, path.lastIndexOf("/")))?.children.get(path.slice(path.lastIndexOf("/") + 1)) as FakeFile | undefined;
const jsonAt = (path: string) => JSON.parse(fileAt(path)?.text ?? "null") as Record<string, any> | null;
const realIcons = (ids: string[] = []) => ids.filter((id) => !id.startsWith("~empty:"));

/** A person (or an AI) edits a JSON file in Explorer. */
function editJson(path: string, edit: (raw: Record<string, any>) => void): void {
  const file = fileAt(path);
  if (file === undefined) throw new Error(`no file ${path}`);
  const raw = JSON.parse(file.text) as Record<string, any>;
  edit(raw);
  file.data = null;
  file.text = `${JSON.stringify(raw, null, 2)}\n`;
  file.size = file.text.length;
  file.mtime = Date.now() + 60_000;
}

async function openLibrary(): Promise<void> {
  await click("tab-svg-builder");
  await click("builder-open-folder");
  await waitUntil(() => text("builder-library-count") === "12", "library scanned");
  await waitUntil(() => q("builder-artboard") !== null, "sheet composed");
}

async function saveTemplate(): Promise<Saved & { folder: string }> {
  const before = savedTemplates().length;
  await click("builder-template-save");
  await waitUntil(() => savedTemplates().length === before + 1 && typeof savedTemplates()[before].folder === "string", "template saved with its folder");
  const t = savedTemplates()[before] as Saved & { folder: string };
  await waitUntil(() => fileAt(`${t.folder}/template.json`) !== undefined, "template.json written");
  return t;
}

async function addArtboard(templateId: string): Promise<Saved & { folder: string }> {
  const before = savedArtboards().length;
  await click(`builder-template-add-artboard-${templateId}`);
  await waitUntil(() => savedArtboards().length === before + 1 && typeof savedArtboards()[before].folder === "string", "artboard added with its folder");
  const a = savedArtboards()[before] as Saved & { folder: string };
  await waitUntil(() => fileAt(`${a.folder}/sheet.json`) !== undefined && fileAt(`${a.folder}/metadata.json`) !== undefined, "artboard files written");
  return a;
}

const register = async () => { await click("builder-register"); await settle(1000); };

function mount(): void {
  ui = createRoot(host);
  act(() => { ui.render(<Workbench />); });
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 })));
  localStorage.clear();
  resetFileSigs();
  resetAppStore();
  const dir = new FakeDir("icons");
  STEMS.forEach((s, i) => addPair(dir, i < 5 ? "food icons" : "interface", s));
  scanned = dir;
  (window as unknown as { showDirectoryPicker: () => Promise<FakeDir> }).showDirectoryPicker = async () => dir;
  host = document.createElement("div");
  document.body.appendChild(host);
  mount();
});

afterEach(() => {
  setIndexRuntime(null);
  act(() => ui.unmount());
  host.remove();
  delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  vi.unstubAllGlobals();
});

describe("🗂 Register reads back files edited outside the app (2026-11-22)", () => {
  it("an edited template.json updates the template — the template on the stage follows — and a second Register finds nothing new", async () => {
    await openLibrary();
    const t1 = await saveTemplate(); // being edited, nothing unsaved
    editJson(`${t1.folder}/template.json`, (raw) => { raw.config.banner.background = "#FF0000"; raw.config.grid.columns = 6; });
    await register();
    await waitUntil(() => savedTemplates()[0].config?.banner.background === "#FF0000", "template updated from its file");
    expect(savedTemplates()[0].config?.grid.columns).toBe(6);
    expect(savedTemplates()[0].name).toBe(t1.name);
    expect(stageConfig().banner.background).toBe("#FF0000"); // the stage shows the file's look
    expect(text("builder-toast")).toMatch(/updated 1 template/);
    await register();
    expect(text("builder-toast")).toMatch(/Nothing new or changed/);
  });

  it("an edited sheet.json and metadata.json update their artboard — the open artboard on the stage follows", async () => {
    await openLibrary();
    const t1 = await saveTemplate();
    const names = (jsonAt(`${t1.folder}/template.json`)!.icons as Array<{ name: string; id: string } | null>).filter((x): x is { name: string; id: string } => x !== null);
    const a1 = await addArtboard(t1.id); // open on the stage
    const [x, y] = names.filter((n) => !realIcons(a1.placedIds).includes(n.id));
    editJson(`${a1.folder}/sheet.json`, (raw) => { raw.config.banner.title = "Dining"; raw.icons = [x.name, null, y.name]; });
    editJson(`${a1.folder}/metadata.json`, (raw) => { raw.title = "Dining icons for menus"; raw.description = "Outline dining icons"; raw.tags = ["dining"]; });
    await register();
    await waitUntil(() => savedArtboards()[0].title === "Dining", "artboard updated from its files");
    expect(realIcons(savedArtboards()[0].placedIds)).toEqual([x.id, y.id]);
    expect(savedArtboards()[0].metadata).toMatchObject({ title: "Dining icons for menus", state: "draft" });
    expect((q("builder-title") as HTMLInputElement).value).toBe("Dining"); // the stage follows
    expect(text("builder-toast")).toMatch(/updated 0 template\(s\) and 1 artboard/);
  });

  it("a template save rewrites its artboards' sheet.json, so Register then pins nothing on them", async () => {
    await openLibrary();
    const t1 = await saveTemplate();
    const a1 = await addArtboard(t1.id);
    await addArtboard(t1.id); // a1 is no longer open
    const columns = jsonAt(`${a1.folder}/sheet.json`)!.config.grid.columns as number;
    await click(`builder-template-${t1.id}`); // open the template's design
    await click("builder-columns-inc");
    await click("builder-template-save");
    await waitUntil(() => jsonAt(`${a1.folder}/sheet.json`)!.config.grid.columns === columns + 1, "a1's sheet.json follows its template");
    await register();
    expect(savedArtboards().find((a) => a.id === a1.id)?.overrides).toEqual({});
    expect(text("builder-toast")).toMatch(/Nothing new or changed/);
  });

  it("the open artboard's unsaved draft (live in its sheet.json) is never read back as an edit", async () => {
    await openLibrary();
    const t1 = await saveTemplate();
    const a1 = await addArtboard(t1.id);
    await typeIn("builder-title", "Draft words");
    await waitUntil(() => jsonAt(`${a1.folder}/sheet.json`)!.config.banner.title === "Draft words", "the draft is live in sheet.json");
    await register();
    expect(savedArtboards()[0].title).toBe(a1.title); // not saved by Register
    expect(text("builder-toast")).toMatch(/Nothing new or changed/);
  });

  it("the stage never writes over a sheet.json changed outside the app; Register reads it and the stage keeps its unsaved edits", async () => {
    await openLibrary();
    const t1 = await saveTemplate();
    const a1 = await addArtboard(t1.id);
    editJson(`${a1.folder}/sheet.json`, (raw) => { raw.config.banner.title = "Outside words"; });
    await typeIn("builder-title", "Stage words");
    await settle(1500);
    expect(jsonAt(`${a1.folder}/sheet.json`)!.config.banner.title).toBe("Outside words");
    expect(text("builder-toast")).toMatch(/changed outside the app/);
    await register();
    await waitUntil(() => savedArtboards()[0].title === "Outside words", "the outside edit is read");
    expect((q("builder-title") as HTMLInputElement).value).toBe("Stage words");
    expect(text("builder-toast")).toMatch(/keeps your unsaved edits/);
  });

  it("artboard files from before this version are replaced from the app once — the old copy waits in .removed versions", async () => {
    await openLibrary();
    const t1 = await saveTemplate();
    const a1 = await addArtboard(t1.id);
    await addArtboard(t1.id); // a1 closed
    act(() => ui.unmount());
    editJson(`${a1.folder}/sheet.json`, (raw) => { raw.config.banner.title = "Hand edit before the update"; });
    localStorage.removeItem(FILE_SIGS_KEY); // as before fingerprints existed
    resetFileSigs();
    mount();
    await openLibrary();
    await waitUntil(() => dirAt(`${a1.folder}/.removed versions`) !== undefined, "old copy kept");
    const kept = [...dirAt(`${a1.folder}/.removed versions`)!.children.values()] as FakeFile[];
    expect(kept).toHaveLength(1);
    expect(kept[0].name.startsWith("sheet.json~")).toBe(true);
    expect(JSON.parse(kept[0].text).config.banner.title).toBe("Hand edit before the update");
    expect(jsonAt(`${a1.folder}/sheet.json`)!.config.banner.title).toBe(a1.title); // the app's saved state
    expect(dirAt(`${t1.folder}/.removed versions`)).toBeUndefined(); // template.json said the same: adopted, not replaced
  });

  it("✓ Save template over a template.json changed outside the app says that this save replaced the change", async () => {
    await openLibrary();
    const t1 = await saveTemplate();
    editJson(`${t1.folder}/template.json`, (raw) => { raw.config.banner.background = "#00FF00"; });
    await click("builder-columns-inc");
    await click("builder-template-save");
    await waitUntil(() => /changes made outside the app/.test(text("builder-toast")), "the replace is reported");
    expect(jsonAt(`${t1.folder}/template.json`)!.config.banner.background).not.toBe("#00FF00");
  });
});

// 2026-12-01 (user): an artboard folder ADDED outside the app is registered, a later small edit of its files
// is read by the next Register, it exports without an error, and its valid metadata is accepted as it arrives.
describe("an artboard folder added outside the app (2026-12-01)", () => {
  const META = { title: "Asian noodle soup bowl icon set", description: "Healthy enjoyment of hot meals. Bowls contain noodles steam and chopsticks",
    tags: ["icon", "pictogram", "vector", "stroke", "line", "editable", "web", "noodles", "bowl", "steam", "soup"] };

  /** A person copies an artboard folder in Explorer and edits the copy. */
  function copyArtboardFolder(from: string, name: string, edit: (sheet: Record<string, any>) => void): string {
    const parent = dirAt(from.slice(0, from.lastIndexOf("/")))!;
    const made = new FakeDir(name);
    parent.children.set(name, made);
    const sheet = JSON.parse(fileAt(`${from}/sheet.json`)!.text) as Record<string, any>;
    edit(sheet);
    const put = (file: string, value: unknown) => { const t = `${JSON.stringify(value, null, 2)}\n`; made.children.set(file, new FakeFile(file, t.length, Date.now() + 60_000, t)); };
    put("sheet.json", sheet);
    put("metadata.json", META);
    return `${from.slice(0, from.lastIndexOf("/"))}/${name}`;
  }

  it("is registered with its valid metadata ACCEPTED; a later small edit is read by the next Register; it exports", async () => {
    await openLibrary();
    const t1 = await saveTemplate();
    const a1 = await addArtboard(t1.id);
    const folder = copyArtboardFolder(a1.folder, "artboard_09_by_hand", (s) => { s.config.banner.title = "BY HAND"; });
    await register();
    await waitUntil(() => savedArtboards().length === 2, "the hand-made artboard is registered");
    const made = () => savedArtboards().find((a) => a.folder === folder)!;
    expect(made().title).toBe("BY HAND");
    expect(made().metadata).toMatchObject({ title: META.title, state: "accepted" }); // valid metadata written outside the app: accepted as it arrives

    editJson(`${folder}/sheet.json`, (raw) => { raw.config.banner.title = "BY HAND 2"; });
    await register();
    await waitUntil(() => made().title === "BY HAND 2", "the small edit is read back");

    editJson(`${folder}/metadata.json`, (raw) => { raw.title = "Asian noodle soup bowl icon collection"; });
    await register();
    await waitUntil(() => made().metadata?.title === "Asian noodle soup bowl icon collection", "the edited metadata is read back");
    expect(made().metadata?.state).toBe("accepted");

    // ✓ Accept metadata works on the checked artboards: a draft edited in the app is accepted in one click
    await click(`builder-artboard-check-${made().id}`);
    expect(q("builder-accept-metadata")).not.toBeNull();
    await click("builder-accept-metadata");
    expect(text("builder-toast")).toMatch(/No draft to accept|accepted on/);
    await click("builder-export-selected");
    await waitUntil(() => dirAt(`${folder}/export`) !== undefined && [...dirAt(`${folder}/export`)!.children.keys()].some((n) => n.endsWith(".svg")), "exported into its own folder");
    // this DOM has no canvas, so the PNG is the one file it cannot make; nothing else may be reported
    expect(text("builder-toast").replace(/[^—]*: PNG: No canvas context for PNG export/g, "")).not.toMatch(/could not|not be found|error|JPEG|EPS|SVG:/i);
  });
});

// 2026-12-01 (user): a template with a big 2 × 2 icon — a sheet.json listing every icon must come back whole.
// On the user's disk such sheets lost exactly the list entries 0, 1 and 8: the three cells under the big icon.
describe("a merged-cell template and an edited sheet.json (2026-12-01)", () => {
  const named = (path: string) => (jsonAt(path)!.icons as Array<{ name?: string; id?: string } | null>);

  it("every icon of the file is on the artboard, on the stage and still in the file afterwards", async () => {
    await openLibrary();
    const t1 = await saveTemplate();
    // the template gets a 4 × 3 grid with a big icon over its first 2 × 2 cells, its icon from the bottom-left cell
    editJson(`${t1.folder}/template.json`, (raw) => { raw.config.grid.columns = 4; raw.config.grid.rows = 3; raw.config.grid.merges = [{ col: 0, row: 0, pick: 2, strokeWidth: 0 }]; });
    await register();
    await waitUntil(() => (savedTemplates()[0].config?.grid as any).merges?.length === 1, "the template has its big cell");
    const a1 = await addArtboard(t1.id);
    // 12 cells, 3 under the big icon: 9 drawn cells — a person lists 9 icons by name
    const ids = [...new Set([...host.querySelectorAll('[data-testid^="builder-asset-"]')].map((el) => (el as HTMLElement).dataset.assetId).filter((x): x is string => x !== undefined))];
    const nine = ids.slice(0, 9).map((id) => ({ id }));
    expect(nine).toHaveLength(9);
    editJson(`${a1.folder}/sheet.json`, (raw) => { raw.icons = nine; raw.config.grid.columns = 4; raw.config.grid.rows = 3; raw.config.grid.merges = [{ col: 0, row: 0, pick: 2, strokeWidth: 0 }]; });
    await register();
    const made = () => savedArtboards().find((a) => a.id === a1.id)!;
    await settle(1500);
    if (realIcons(made().placedIds).length !== 9) throw new Error("DBG " + JSON.stringify({ placed: made().placedIds, file: named(`${a1.folder}/sheet.json`), toast: text("builder-toast") }));
    await waitUntil(() => realIcons(made().placedIds).length === 9, "all nine icons are on the artboard");
    await settle(1500); // the app brings its files in step, the stage follows
    expect(realIcons(made().placedIds)).toHaveLength(9);
    expect(named(`${a1.folder}/sheet.json`).filter((x) => x !== null)).toHaveLength(9);
    // open another thing and come back: still nine, in the app and in the file
    await click(`builder-template-open-${t1.id}`);
    await settle(300);
    await act(async () => { q(`builder-artboard-${a1.id}`)!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); });
    await settle(1500);
    expect(realIcons(made().placedIds)).toHaveLength(9);
    expect(named(`${a1.folder}/sheet.json`).filter((x) => x !== null)).toHaveLength(9);
    expect(host.querySelectorAll('[data-testid="builder-artboard"] [data-asset-id]').length).toBeGreaterThanOrEqual(9);

    // the same nine written ONE ENTRY PER GRID CELL, null under the big icon (cells 0, 1 and 5; cell 4 gives it): all nine again, none shifted
    const byCell = Array.from({ length: 12 }, (_, pos) => pos).map((pos) => ([0, 1, 5].includes(pos) ? null : { id: ids[pos < 5 ? pos - 2 : pos - 3] }));
    editJson(`${a1.folder}/sheet.json`, (raw) => { delete raw.iconOrder; raw.icons = byCell; raw.name = "by cell"; raw.config.banner.title = "BY CELL"; });
    await register();
    await waitUntil(() => made().title === "BY CELL", "the by-cell file is read");
    expect(realIcons(made().placedIds)).toHaveLength(9);
    expect(made().placedIds!.slice(0, 9)).toEqual(ids.slice(0, 9)); // the first drawn cell holds the first icon — nothing empty in front
    await settle(1500);
    expect(jsonAt(`${a1.folder}/sheet.json`)!.iconOrder).toBe("cells"); // the app's own copy says its form
    expect(named(`${a1.folder}/sheet.json`).filter((x) => x !== null)).toHaveLength(9);
  });

  it("with Automatic save on, going between a plain artboard and the merged one never drops its icons", async () => {
    await openLibrary();
    const plain = await saveTemplate();
    const p1 = await addArtboard(plain.id);
    const t1 = await saveTemplate();
    editJson(`${t1.folder}/template.json`, (raw) => { raw.config.grid.columns = 4; raw.config.grid.rows = 3; raw.config.grid.merges = [{ col: 0, row: 0, pick: 2, strokeWidth: 0 }]; });
    await register();
    const merged = () => savedTemplates().find((t) => t.id === t1.id)!;
    await waitUntil(() => (merged().config?.grid as any).merges?.length === 1, "the template has its big cell");
    const a1 = await addArtboard(t1.id);
    const ids = [...new Set([...host.querySelectorAll('[data-testid^="builder-asset-"]')].map((el) => (el as HTMLElement).dataset.assetId).filter((x): x is string => x !== undefined))];
    editJson(`${a1.folder}/sheet.json`, (raw) => { raw.icons = ids.slice(0, 9).map((id) => ({ id })); raw.config.grid.columns = 4; raw.config.grid.rows = 3; raw.config.grid.merges = [{ col: 0, row: 0, pick: 2, strokeWidth: 0 }]; });
    await register();
    const made = () => savedArtboards().find((a) => a.id === a1.id)!;
    await waitUntil(() => realIcons(made().placedIds).length === 9, "all nine icons are on the artboard");
    const box = q("builder-auto-save") as HTMLInputElement;
    await act(async () => { box.click(); });
    const open = async (id: string, wait: number) => { await act(async () => { q(`builder-artboard-${id}`)!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); }); await settle(wait); };
    await click(`builder-template-check-${plain.id}`); // both templates' artboards are listed
    await click(`builder-template-check-${t1.id}`);
    for (const wait of [0, 50, 700, 0, 1500]) { await open(p1.id, wait); await open(a1.id, wait); }
    // a reload with the merged artboard open (Automatic register on): boot, scan, register and save all run again
    await click("builder-auto-register");
    for (let round = 0; round < 2; round += 1) {
      await act(async () => { ui.unmount(); });
      mount();
      await click("tab-svg-builder");
      await click("builder-open-folder");
      await waitUntil(() => text("builder-library-count") === "12", "library scanned after the reload");
      await settle(2500);
      if (realIcons(made().placedIds).length !== 9) throw new Error("DBG reload " + round + " " + JSON.stringify(made().placedIds));
      for (const t of [plain.id, t1.id]) if (!(q(`builder-template-check-${t}`) as HTMLInputElement).checked) await click(`builder-template-check-${t}`);
      await open(p1.id, 300); await open(a1.id, 900);
    }
    await settle(1500);
    expect(realIcons(made().placedIds)).toHaveLength(9);
    expect((jsonAt(`${a1.folder}/sheet.json`)!.icons as unknown[]).filter((x) => x !== null)).toHaveLength(9);
  });
});

// 2026-12-01 (user): "the app rewrites the json … with the older version in the app. Do not rewrite the file: do a
// copy first, then read the copy to make sure old and new are the same." A file the app read with a loss (icons that
// did not fit, not valid JSON) stays the user's; and before the app writes over ANY file, the old text is in the trash.
describe("no file is written over without a checked copy (2026-12-01)", () => {
  const trashOf = (folder: string) => [...(dirAt(`${folder}/.removed versions`)?.children.values() ?? [])] as FakeFile[];

  it("the app's own older sheet.json is copied into .removed versions before the newer one is written", async () => {
    await openLibrary();
    const t1 = await saveTemplate();
    const a1 = await addArtboard(t1.id);
    await addArtboard(t1.id); // a1 is no longer open
    const old = fileAt(`${a1.folder}/sheet.json`)!.text;
    const columns = JSON.parse(old).config.grid.columns as number;
    await click(`builder-template-${t1.id}`);
    await click("builder-columns-inc");
    await click("builder-template-save");
    await waitUntil(() => jsonAt(`${a1.folder}/sheet.json`)!.config.grid.columns === columns + 1, "a1's sheet.json follows its template");
    const copies = trashOf(a1.folder).filter((f) => f.name.startsWith("sheet.json~"));
    expect(copies).toHaveLength(1);
    expect(copies[0].text).toBe(old);
  });

  it("when the copy cannot be made the file is NOT written over, and the app says so", async () => {
    await openLibrary();
    const t1 = await saveTemplate();
    const a1 = await addArtboard(t1.id);
    await addArtboard(t1.id);
    const old = fileAt(`${a1.folder}/sheet.json`)!.text;
    vi.spyOn(dirAt(a1.folder)!, "getDirectoryHandle").mockRejectedValue(new Error("refused"));
    await click(`builder-template-${t1.id}`);
    await click("builder-columns-inc");
    await click("builder-template-save");
    await waitUntil(() => /not written over/.test(text("builder-toast")), "the app says the file was left");
    expect(fileAt(`${a1.folder}/sheet.json`)!.text).toBe(old);
  });

  it("the stage copies a text it did not write itself (an outside edit Register read) once, before writing over it", async () => {
    await openLibrary();
    const t1 = await saveTemplate();
    const a1 = await addArtboard(t1.id);
    editJson(`${a1.folder}/sheet.json`, (raw) => { raw.config.banner.title = "Outside words"; });
    const outside = fileAt(`${a1.folder}/sheet.json`)!.text;
    await register();
    await waitUntil(() => savedArtboards()[0].title === "Outside words", "the outside edit is read");
    await typeIn("builder-title", "First words");
    await waitUntil(() => jsonAt(`${a1.folder}/sheet.json`)!.config.banner.title === "First words", "the draft is in sheet.json");
    await typeIn("builder-title", "Second words");
    await waitUntil(() => jsonAt(`${a1.folder}/sheet.json`)!.config.banner.title === "Second words", "the second draft is in sheet.json");
    const copies = trashOf(a1.folder);
    expect(copies).toHaveLength(1);
    expect(copies[0].text).toBe(outside);
  });

  it("a sheet.json with more icons than the sheet has cells is read, said, and stays the user's file", async () => {
    await openLibrary();
    const t1 = await saveTemplate();
    const a1 = await addArtboard(t1.id);
    await addArtboard(t1.id);
    const ids = [...new Set([...host.querySelectorAll('[data-testid^="builder-asset-"]')].map((el) => (el as HTMLElement).dataset.assetId).filter((x): x is string => x !== undefined))];
    editJson(`${a1.folder}/sheet.json`, (raw) => { raw.config.grid.columns = 2; raw.config.grid.rows = 2; raw.icons = ids.slice(0, 6).map((id) => ({ id })); });
    const mine = fileAt(`${a1.folder}/sheet.json`)!.text;
    await register();
    expect(text("builder-toast")).toMatch(/2 icon\(s\) did not fit/);
    await settle(1500);
    expect(fileAt(`${a1.folder}/sheet.json`)!.text).toBe(mine);
    await register();
    await settle(1500);
    expect(fileAt(`${a1.folder}/sheet.json`)!.text).toBe(mine);
  });

  it("a sheet.json that is not valid JSON is never written over", async () => {
    await openLibrary();
    const t1 = await saveTemplate();
    const a1 = await addArtboard(t1.id);
    await addArtboard(t1.id);
    const file = fileAt(`${a1.folder}/sheet.json`)!;
    file.data = null; file.text = "{ \"icons\": [ half written"; file.size = file.text.length; file.mtime = Date.now() + 60_000;
    await register();
    expect(text("builder-toast")).toMatch(/not valid JSON/);
    await settle(1500);
    expect(fileAt(`${a1.folder}/sheet.json`)!.text).toBe("{ \"icons\": [ half written");
  });
});
