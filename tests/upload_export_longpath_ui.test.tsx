// @vitest-environment happy-dom
// upload_export_longpath_ui.test.tsx — "SVG to upload", a pair folder at Windows'
// path limit (2026-12-08, user: "the folder and file exist… after export it says
// Failed: A requested file or directory could not be found at the time an
// operation was processed"). ✎ Rename for upload gave the row a name built from
// Title + Description that its export folder cannot hold. The export now cuts
// it at a whole word, commits, and the ROW tells the truth: the name its files
// carry, a note under the status, and the count on the batch line.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { resetAppStore } from "../src/state/appstore";
import { serializePairMeta } from "../src/lib/pairmeta";
import { sha256HexText } from "../src/lib/upload/hash";
import { saveUploadSettings, loadUploadSettings } from "../src/upload/settingsstore";
import { rememberMeta } from "../src/upload/metacache";
import { clearUploadNamesInMemory, getUploadName } from "../src/upload/uploadnamestore";
import { resetAllRenameProgress } from "../src/upload/renameprogress";
import { clearRenameFeedback } from "../src/upload/renamefeedback";
import { BinDir, BinFile } from "./helpers/binfakefs";
import type { FakeDir } from "./helpers/fakefs";
import { pairFile } from "./helpers/pairfile";
import { settle, waitUntil } from "./helpers/quiet";
import { svgVersion } from "./helpers/svgpair";
import { DeepPairDir } from "./helpers/tightdir";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const savedHandles = vi.hoisted(() => new Map<string, unknown>());
vi.mock("../src/batch/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/batch/store")>();
  return {
    ...actual,
    saveHandles: vi.fn(async (k: string, v: unknown) => { savedHandles.set(k, v); }),
    loadHandles: vi.fn(async (k: string) => savedHandles.get(k) ?? null),
  };
});

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z" fill="none" stroke="#111111" stroke-width="2"/></svg>';
const REL = "cafe/coffee";
/** What ✎ Rename for upload builds from the Title + Description below: 132 characters. */
const WANTED = "Set_of_assorted_cafe_food_icons_Providing_refreshing_culinary_enjoyment_for_customers_with_drinks_machine_cup_mug_boba_donut_sandwich";
/** What a folder with 60 characters of room holds (`<name>.jpeg.crswap` is 53). */
const FITTED = "Set_of_assorted_cafe_food_icons_Providing";

/** One approved pair in `cafe/coffee`, whose export folder — made by the first export — is at the path limit. */
function workspace(): { root: BinDir; pair: DeepPairDir; id: string } {
  const root = new BinDir("workspace");
  const cafe = new BinDir("cafe");
  const pair = new DeepPairDir("coffee", 60);
  root.children.set("cafe", cafe);
  cafe.children.set("coffee", pair);
  const id = pairFile(REL, "coffee_AI.png").id;
  const meta = serializePairMeta(pairFile(REL, "coffee_AI.png", { id, versions: [svgVersion(`${REL}/coffee_AI.svg`, { version: 1, review: "approved" })] }));
  pair.children.set("coffee_AI.png", new BinFile("coffee_AI.png", "ai", 3100));
  pair.children.set("coffee_AI.svg", new BinFile("coffee_AI.svg", SVG, 3400));
  pair.children.set("coffee_AI.svg.json", new BinFile("coffee_AI.svg.json", meta, 3500));
  return { root, pair, id };
}

let host: HTMLDivElement;
let ui: Root;
let ws: ReturnType<typeof workspace>;
const q = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => q(id)?.textContent ?? "";

async function click(id: string): Promise<void> {
  await waitUntil(() => q(id) !== null, `element ${id}`);
  const el = q(id)!;
  await waitUntil(() => (el as HTMLButtonElement).disabled !== true, `${id} enabled`);
  await act(async () => { el.click(); });
  await settle(0);
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 })));
  localStorage.clear();
  savedHandles.clear();
  clearUploadNamesInMemory();
  resetAllRenameProgress();
  clearRenameFeedback();
  resetAppStore();
  ws = workspace();
  (window as unknown as { showDirectoryPicker: () => Promise<BinDir> }).showDirectoryPicker = async () => ws.root;
  host = document.createElement("div");
  document.body.appendChild(host);
  ui = createRoot(host);
  act(() => { ui.render(<Workbench />); });
});

afterEach(() => {
  vi.restoreAllMocks();
  act(() => ui.unmount());
  host.remove();
  delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  vi.unstubAllGlobals();
});

describe("SVG to upload: an upload file name the export folder cannot hold", () => {
  it("is shortened at a whole word, the package commits, and the row shows the name its files carry", async () => {
    const cur = loadUploadSettings();
    saveUploadSettings({ ...cur, defaults: { ...cur.defaults, includeSvg: true, includeJpeg: false, includeEps: false, expandText: false } });
    rememberMeta(`sha256:${await sha256HexText(SVG)}`, {
      state: "accepted",
      meta: {
        title: "Set of assorted cafe food icons",
        description: "Providing refreshing culinary enjoyment for customers with drinks machine cup mug boba donut sandwich",
        tags: ["icon", "pictogram", "vector", "stroke", "line", "editable", "web", "coffee", "cafe", "cup"],
        name: "coffee",
      },
    });

    await click("tab-upload");
    await click("upload-open-folder-empty");
    await waitUntil(() => q(`upload-row-${ws.id}`) !== null, "the row is listed");
    await waitUntil(() => q("upload-busy") === null, "source hashes and metadata restored");
    await click(`upload-check-${ws.id}`);
    await click("upload-rename-selected");
    await waitUntil(() => text(`upload-export-name-${ws.id}`).includes(WANTED), "the long upload name is on the row");

    await click("upload-export-selected");
    await waitUntil(() => /processed|failed/i.test(text(`upload-status-${ws.id}`)), "the export ended");

    expect(q(`upload-status-${ws.id}`)?.querySelector(".svg-badge")?.textContent).toBe("Processed");
    expect(text(`upload-status-${ws.id}`)).not.toMatch(/could not be found/);
    const exportDir = ws.pair.children.get("export") as FakeDir;
    expect([...exportDir.children.keys()].sort()).toEqual([`${FITTED}.svg`, "export.json"]);
    // the row names what is on disk — not the name that did not fit
    expect(text(`upload-export-name-${ws.id}`)).toBe(`upload → ${FITTED}`);
    expect(getUploadName(ws.id)).toBe(FITTED);
    expect(text(`upload-note-${ws.id}`)).toBe(`File name shortened to fit the folder's path (Windows allows 260 characters): ${FITTED}`);
    expect(text("upload-toast")).toMatch(/1 file name shortened to fit the folder path/);

    // a second export of the same row has nothing left to shorten
    await click("upload-export-selected");
    await waitUntil(() => /Exported 1 icon/.test(text("upload-toast")) && !/shortened/.test(text("upload-toast")), "the second export says nothing about names");
    expect([...exportDir.children.keys()].sort()).toEqual([`${FITTED}.svg`, "export.json"]);
  }, 20_000);
});
