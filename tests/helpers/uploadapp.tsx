// uploadapp.tsx — the whole app on 🗄 Database with the real database code (helpers/statedb.ts), for the tests of SVG to upload:
// the approved icons cat and dog, and the finished files a test gives them. The AI is played: `ai.answers`, in order.
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, vi } from "vitest";
import { pairId } from "../../src/lib/pairing";
import { newExportRecord } from "../../src/lib/upload/export";
import { cleanMetadata, MANDATORY_TAGS, metadataFingerprint } from "../../src/lib/upload/meta";
import { DEFAULT_UPLOAD_SETTINGS, settingsFingerprint } from "../../src/lib/upload/settings";
import { buildUploadName } from "../../src/lib/upload/uploadname";
import { sha256HexText } from "../../src/lib/upload/hash";
import { followTiming } from "../../src/library/filefollower";
import { editTiming, resetFileFollow } from "../../src/library/filefollow";
import { resetFileLinks } from "../../src/library/filelinks";
import { resetPackageNotes } from "../../src/library/packagenotes";
import { resetAppStore } from "../../src/state/appstore";
import { setLibraryMode } from "../../src/state/librarymode";
import Workbench from "../../src/ui/Workbench";
import { dbSettings } from "../../src/upload/dbstate";
import { saveGeminiKey } from "../../src/upload/keystore";
import { textSaveTiming } from "../../src/upload/textsave";
import { clearUploadNamesInMemory } from "../../src/upload/uploadnamestore";
import { resetStockHistory } from "../../src/stockupload/historystore";
import { minimalJpeg } from "./minijpeg";
import { settle, waitUntil } from "./quiet";
import { startStateHelper, type StateHelper } from "./statedb";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export const SVG = (n: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><path fill="#112233" d="M3 3h${n.charCodeAt(0) % 9 + 9}v18H3z"/></svg>`;
export const MADE = "2026-12-25T10:00:00.000Z", SETTINGS = dbSettings(DEFAULT_UPLOAD_SETTINGS), idOf = (n: string) => pairId(`icons/${n}`, n, "");
export type Text = { title: string; description: string; tags: string[]; name: string };
export const words = (what: string): Text => ({ title: `Set of assorted ${what} icons`, description: `Providing clear ${what} symbols for pages with fog cloud sun rain snow wind`, tags: [...MANDATORY_TAGS, "fog", "cloud", "rain"], name: what });
export const FIRST = words("weather"), SECOND = words("forecast"), nameOf = (t: Text) => buildUploadName(t);
export const answer = (t: Text) => `Title 1: a\nTitle 2: b\nTitle: ${t.title}\nDescription: ${t.description}\nTags: ${t.tags.join(", ")}\nName: ${t.name}`;
export const icon = (n: string) => {
  const svgPath = `icons/${n}/${n}.svg`, asset = { id: idOf(n), label: `The ${n}`, base: n, suffix: "", svgPath, svgName: `${n}.svg`, metaPath: `${svgPath}.json`, category: "food", style: "base", fingerprint: "10:1", version: 1, tags: [], approved: true };
  return { id: idOf(n), name: n, label: asset.label, style: "base", category: "food", svg: SVG(n), version: 1, fingerprint: asset.fingerprint, tags: [], sourcePath: svgPath, asset };
};
/** Finished files as the app makes them for an icon without text: under the working name. */
export async function files(n: string, text: Text | null = null, uploadName = n) {
  const id = idOf(n), out = (ext: string) => ({ path: `icons/${n}/export/${uploadName}.${ext}`, bytes: 100, hash: "sha256:x" });
  const record = newExportRecord({
    pair: { id, base: n, suffix: "", dir: `icons/${n}` }, workName: n, uploadName, source: { svgPath: `icons/${n}/${n}.svg`, version: 1, approval: "approved", fingerprint: `sha256:${await sha256HexText(SVG(n))}` },
    settings: { defaults: DEFAULT_UPLOAD_SETTINGS, overrides: {}, effective: SETTINGS, fingerprint: settingsFingerprint(SETTINGS) },
    svgo: { enabled: true, version: "3", config: "default", beforeBytes: 10, afterBytes: 10, beforeHash: "0", afterHash: "0" }, epsEnabled: true, now: MADE });
  const metadata = text === null ? null : { ...text, state: "accepted", prompt: "", provider: "gemini", model: "m", requestId: null, usage: { input: 1, output: 1, total: 2 }, cost: null, costBasis: "none", fingerprint: metadataFingerprint(cleanMetadata(text)), validation: { ok: true, errors: [], warnings: [] } };
  return { id, kind: "icon", exportDir: `icons/${n}/export`, stem: uploadName, svg: SVG(n), epsBase64: btoa("%!PS-Adobe-3.0"), sheet: null,
    record: { ...record, stage: "committed", status: "processed", metadata, outputs: { svg: out("svg"), jpg: null, eps: out("eps") }, timestamps: { preparedAt: MADE, committedAt: MADE } } };
}

export let db: StateHelper;
export const ai = { answers: [] as string[], asked: 0 };
let host: HTMLDivElement, ui: Root;
export const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
export const text = (id: string) => q(id)?.textContent ?? "";
export const click = async (id: string) => { await waitUntil(() => q(id) !== null && (q(id) as HTMLButtonElement).disabled !== true, `${id} can be clicked`); await act(async () => { q(id)!.click(); }); await settle(0); };
export type Package = { id: string; stem: string; record: { uploadName: string; metadata: Text & { state: string } | null } };
export const packageOf = async (n: string) => ((await db.post("/library/packages/list")).packages as Package[]).find((p) => p.id === idOf(n))!;
export const filesOf = async (n: string) => (await db.post("/library/packages/files", { id: idOf(n) })).files as { svg: string; epsBase64: string };
export const sent = () => db.calls.filter((c) => c.url === "/library/packages/put").flatMap((c) => (c.body.items as Array<{ id: string }>).map((i) => i.id));
export const note = (n: string) => text(`upload-db-${idOf(n)}`);
export const named = async (n: string, name: string) => { for (const end = Date.now() + 9000; (await packageOf(n)).stem !== name || note(n) !== "✓ In DB";) { if (Date.now() > end) throw new Error(`never ${name}: ${(await packageOf(n)).stem} · ${note(n)} · ${text("upload-toast")}`); await settle(60); } };
export async function start(...icons: string[]): Promise<void> {
  await act(async () => { ui.render(<Workbench />); });
  await click("tab-upload");
  await waitUntil(() => icons.every((n) => q(`upload-row-${idOf(n)}`) !== null) && q("upload-busy") === null, "the list", 8000);
}
export const type = async (id: string, value: string) => { const el = q(id) as HTMLInputElement; await act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value); el.dispatchEvent(new Event("input", { bubbles: true })); }); };
export const generate = async (how: "gen" | "regen", n: string) => { if (q(`upload-meta-${how}-${idOf(n)}`) === null) await click(`upload-row-${idOf(n)}`); await click(`upload-meta-${how}-${idOf(n)}`); await click("upload-meta-confirm"); };

const TIMING = { ...followTiming }, SAVE = { ...textSaveTiming };
/** Called once in a test file. */
export function uploadApp(): void {
  beforeEach(async () => {
    localStorage.clear(); resetAppStore(); resetPackageNotes(); resetFileLinks(); resetFileFollow(); clearUploadNamesInMemory(); resetStockHistory();
    Object.assign(followTiming, { gatherMs: 20, restMs: 0, lookMs: 20, againMs: 200 });
    db = startStateHelper(); Object.assign(ai, { answers: [], asked: 0 }); editTiming.quietMs = 60;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (!String(url).includes("generativelanguage")) return db.fetch(url, init);
      ai.asked += 1;
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: ai.answers.shift() ?? "" }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 2, totalTokenCount: 3 } }), { status: 200 });
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => ({ fillStyle: "", fillRect: () => undefined, drawImage: () => undefined }) as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, cb: BlobCallback) { cb(new Blob([minimalJpeg(this.width, this.height) as BlobPart], { type: "image/jpeg" })); });
    vi.stubGlobal("showDirectoryPicker", vi.fn());
    setLibraryMode("database");
    await saveGeminiKey(`AIza${"x".repeat(35)}`);
    await db.post("/library/icons/put", { icons: [icon("cat"), icon("dog")] });
    host = document.createElement("div"); document.body.append(host); ui = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => { ui.unmount(); });
    host.remove(); Object.assign(followTiming, TIMING); Object.assign(textSaveTiming, SAVE);
    vi.restoreAllMocks(); vi.unstubAllGlobals(); await db.close();
  });
}
/** The page alone, on no tab yet. */
export const render = () => act(async () => { ui.render(<Workbench />); });
