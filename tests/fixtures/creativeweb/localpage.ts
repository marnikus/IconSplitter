// localpage.ts — the robot's page over the stand-in Creative Market, inside this test's own document: the REAL
// in-page steps, no browser.

import { readFileSync } from "node:fs";
import path from "node:path";
import { pageOf, type CreativePage } from "../../../tools/bridge/creativeweb/page.mjs";
import { pageKit } from "../../../tools/bridge/creativeweb/steps.mjs";
import { fakeCreative } from "./fakeclient.mjs";
import { createCreativeState, type CreativeFlags, type CreativeState } from "./fakestate.mjs";

export const editorHtml = (): string => readFileSync("tests/fixtures/creativeweb/editor.html", "utf8");

/** No picture is ever loaded or laid out in a test's document: one with an address counts as loaded, as wide as its style says. */
function picturesLoad(): void {
  Object.defineProperty(HTMLImageElement.prototype, "complete", { configurable: true, get: () => true });
  Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", { configurable: true, get(this: HTMLImageElement) { return this.getAttribute("src") === null ? 0 : 1; } });
  HTMLImageElement.prototype.getBoundingClientRect = function wide(this: HTMLImageElement) { return new DOMRect(0, 0, Number.parseFloat(this.style.width) || 0, 0); };
}

export interface LocalCreative { page: CreativePage; site: CreativeState; calls: string[] }

export function localCreative(flags: CreativeFlags = {}): LocalCreative {
  const site = createCreativeState(flags);
  picturesLoad();
  const later = <T>(value: T) => new Promise<T>((resolve) => { setTimeout(() => resolve(value), 2); });
  const client = fakeCreative(window, {
    html: editorHtml(), flags,
    api: { note: (what) => { site.notes.push(what); }, tags: (query) => later(site.tags(query)), file: (kind, file) => later(site.file(kind, file)), save: (product) => later(site.save(product)), publish: (product) => later(site.publish(product)) },
  });
  const calls: string[] = [];
  /** What Chrome does when a program gives a field its files. */
  const attach = async (selector: string, files: string[]) => {
    const input = document.querySelector(selector);
    if (input === null) return false;
    Object.defineProperty(input, "files", { configurable: true, value: files.map((file) => ({ name: path.basename(file), size: 10 })) });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  };
  const write = async (text: string) => {
    const editor = document.querySelector("#product-description-editor .ProseMirror")!;
    editor.textContent = text;
    editor.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const page = pageOf(async (step, arg) => { if (step.name !== "readPage") calls.push(step.name); return step(pageKit(), arg); }, { open: async () => { calls.push("open"); client.open(); }, attach, write }, location.origin);
  return { page, site, calls };
}

/** Real timing shrunk. What only ends a wait that failed stays long enough for a busy computer. */
export const FAST = {
  pollMs: 1, calmReads: 2, loginMs: 1500, humanMs: 1500, loadMs: 1500, reopenMs: 40, arriveMs: 40, stepMs: 900, pasteMs: 150, saveMs: 500, uploadMs: 900, pictureMs: 900, firstMs: 600, settleMs: 60, lostMs: 900, againMs: 40, tagMs: 120,
};
