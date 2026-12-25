// @vitest-environment happy-dom
// svg_previews_kept.test.tsx — Generate SVG reads an SVG again only when its file changed (2026-12-25; user: "after
// changing or deleting icons it start rereading reloading icons … again? why"). Every scan with any difference — a
// decision is one, and every return to the tab scans — threw away all previews already read.
import { act } from "react";
import { expect, it } from "vitest";
import { pairId } from "../src/lib/pairing";
import { serializePairMeta } from "../src/lib/pairmeta";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { pairFile } from "./helpers/pairfile";
import { waitUntil } from "./helpers/quiet";
import { svgVersion } from "./helpers/svgpair";
import { click, host, installSvgPanelHooks, mount, q } from "./helpers/svgpanel";

installSvgPanelHooks();
const NAMES = ["apple", "bread", "cake"], id = (name: string) => pairId("icons", name, "");
const art = (mark: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M8 8L56 8L56 56Z" fill="${mark}"/></svg>`;

/** An SVG whose reading is counted; its size and time alone (what a scan asks) are not a reading. */
class CountedSvg extends FakeFile {
  constructor(name: string, text: string, private readonly reads: string[]) { super(name, text.length, 3000, text); }
  async getFile(): Promise<File> {
    const file = await super.getFile(), text = file.text.bind(file);
    Object.defineProperty(file, "text", { value: () => { this.reads.push(this.name); return text(); } });
    return file;
  }
}

function folder(): { root: FakeDir; reads: string[]; svg: (name: string) => CountedSvg } {
  const root = new FakeDir("kept"), sub = new FakeDir("icons"), reads: string[] = [];
  root.children.set("icons", sub);
  const add = (f: FakeFile) => sub.children.set(f.name, f);
  for (const name of NAMES) {
    add(new FakeFile(`${name}.png`, 12, 1000, "a")); add(new FakeFile(`${name}_AI.png`, 20, 2000, "b"));
    add(new CountedSvg(`${name}_AI.svg`, art("#a00001"), reads));
    const meta = serializePairMeta(pairFile("icons", `${name}_AI.png`, { id: id(name), versions: [svgVersion(`icons/${name}_AI.svg`)] }));
    add(new FakeFile(`${name}_AI.svg.json`, meta.length, 3100, meta));
  }
  const records = NAMES.map((n) => ({ pair_id: id(n), source: `icons/${n}.png`, ai_result: `icons/${n}_AI.png`, decision: "approved", reviewed_at: "2026-10-01T09:00:00.000Z" }));
  const text = JSON.stringify({ records });
  root.children.set("review-decisions.json", new FakeFile("review-decisions.json", text.length, 50, text));
  return { root, reads, svg: (name) => sub.children.get(`${name}_AI.svg`) as CountedSvg };
}

const rescan = async () => {
  await click(q("[data-testid=svg-rescan]")!);
  await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
};
const opened = async () => {
  const made = folder();
  await mount(made.root);
  await waitUntil(() => NAMES.every((n) => made.reads.includes(`${n}_AI.svg`)), "every preview is read once");
  await act(async () => { await new Promise((r) => setTimeout(r, 100)); });
  made.reads.length = 0;
  return made;
};

it("a scan after a decision reads no SVG again", async () => {
  const { reads } = await opened();
  await click(q(`[data-testid="svg-approve-${id("apple")}"]`)!);
  await rescan();
  expect(reads).toEqual([]);
  expect(host.querySelectorAll('[data-testid^="svg-row-"]').length).toBeGreaterThanOrEqual(3);
});

it("an SVG changed by another program is read again by the next scan — that one only, also when nothing else changed", async () => {
  const { reads, svg } = await opened();
  Object.assign(svg("bread"), { text: art("#b00002"), size: 999, mtime: 9000 });
  await rescan();
  expect(reads).toEqual(["bread_AI.svg"]);
});

it("an SVG that could not be read is tried again by the next scan", async () => {
  const made = folder(), broken = made.svg("cake"), getFile = broken.getFile.bind(broken);
  let refuse = false;
  broken.getFile = async () => { const file = await getFile(); if (refuse) Object.defineProperty(file, "text", { value: async () => { throw new Error("locked by another program"); } }); return file; };
  refuse = true;
  await mount(made.root);
  await waitUntil(() => made.reads.includes("bread_AI.svg"), "the others are read");
  await act(async () => { await new Promise((r) => setTimeout(r, 100)); });
  refuse = false; made.reads.length = 0;
  await rescan();
  expect(made.reads).toEqual(["cake_AI.svg"]);
});
