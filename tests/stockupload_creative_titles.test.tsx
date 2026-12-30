// @vitest-environment happy-dom
// The title on Creative Market (user, 2026-12-27: "ask generate metadata before uploading vs gemini so it shorter than
// this limit. add one more metadata field for creative market. But do not keep it in files … only in DB"): what Gemini is
// asked, what is kept and where, the field in the row and in the confirmation, and the upload itself. Gemini is a stand-in.

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CREATIVE_DEFAULTS, CREATIVE_ID, CREATIVE_OPTIONS, CREATIVE_PRESET } from "../src/lib/stockupload/creativemarket";
import { buildStockUploadPlan } from "../src/lib/stockupload/plan";
import { cleanTitle, cutTitle, fitsTitle, parseTitles, titlePrompt } from "../src/lib/stockupload/shorttitle";
import type { ExportedItem } from "../src/lib/stockupload/types";
import { resetAdobeRun } from "../src/stockupload/adoberun";
import CreativeRunNote from "../src/stockupload/CreativeRunNote";
import { saveCreativeSettings } from "../src/stockupload/creativesettings";
import CreativeTitleField from "../src/stockupload/CreativeTitleField";
import { creativeTitleOf, CREATIVE_TITLES_KEY, getCreativeTitles, parseCreativeTitles, saveCreativeTitles, withoutCreativeTitle } from "../src/stockupload/creativetitles";
import { writeCreativeTitles } from "../src/stockupload/creativetitlerun";
import { getStockHistory, resetStockHistory } from "../src/stockupload/historystore";
import { executeStockUploadBatch } from "../src/stockupload/runupload";
import { folderOf, packages, withSvg } from "./helpers/factoryitems";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let key: string | null = "a stand-in key";
vi.mock("../src/upload/keystore", () => ({ loadGeminiKey: async () => key }));
vi.mock("../src/stockupload/creativepreview", () => ({ drawCreativePreviews: async () => [new Uint8Array([1]), new Uint8Array([2])] }));

const LONG = "Accounting and bookkeeping line icon collection";
const titled = (item: ExportedItem, title: string): ExportedItem => ({ ...item, record: { ...item.record, metadata: { ...item.record.metadata!, title } } });
const plain = withSvg(packages("garden", 4, { sheet: true }));
const ITEMS = [titled(plain[0], LONG), titled(plain[1], "Garden tools and plants for spring and summer"), titled(plain[2], "Garden icons")];

interface Gemini { asked: string[]; starts: any[] }
/** Answers each question with the next text; the helper's own routes accept everything. */
function gemini(...answers: Array<string | number>): Gemini {
  const seen: Gemini = { asked: [], starts: [] };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (url.includes("generateContent")) {
      const answer = answers[seen.asked.push(JSON.stringify(JSON.parse(init!.body as string).contents[0].parts)) - 1] ?? "";
      return typeof answer === "number" ? json({ error: { message: "refused" } }, answer) : json({ candidates: [{ content: { parts: [{ text: answer }] }, finishReason: "STOP" }] });
    }
    if (url.includes("/creative-web/file")) return json({ ok: true, file: "f" });
    if (url.includes("/creative-web/start")) { seen.starts.push(JSON.parse(init!.body as string)); return json({ ok: true, runId: "r1" }); }
    const products = (seen.starts[0]?.products ?? []).map((p: { id: string; title: string }) => ({ id: p.id, title: p.title, state: "draft", path: "", note: "", unknownTags: [], leftTags: [] }));
    return json({ run: { runId: "r1", job: "creative", state: "ended", progress: null, result: { ok: true, reason: "", submitted: products.length, stuck: [], steps: [], products, publish: false } } });
  }));
  return seen;
}
const answer = (...titles: string[]) => JSON.stringify(titles.map((title, k) => ({ n: k + 1, title })));

beforeEach(() => { localStorage.clear(); key = "a stand-in key"; resetAdobeRun(); resetStockHistory(); saveCreativeSettings({ ...CREATIVE_DEFAULTS, by: "window", ai: "no" }); });
afterEach(() => { vi.unstubAllGlobals(); });

describe("the words", () => {
  it("fit up to 36 characters", () => {
    expect([LONG, "x".repeat(37), "x".repeat(36), " "].map(fitsTitle)).toEqual([false, false, true, false]);
    expect([cleanTitle(' "Food\n Icons." '), cutTitle("Accounting and bookkeeping line icon and more"), cutTitle(LONG)]).toEqual(["Food Icons", "Accounting and bookkeeping line icon", "Accounting and bookkeeping line icon"]);
    expect(cutTitle("Garden flowers and tools for the and icons")).toBe("Garden flowers and tools");
  });

  it("ask for all products in one question, with the limit", () => {
    const prompt = titlePrompt([{ title: LONG, tags: ["tax", "money"] }, { title: "Garden", tags: [] }]);
    expect(prompt).toMatch(/At most 36 characters/);
    expect(prompt).toContain(`1. ${LONG} (keywords: tax, money)\n2. Garden`);
  });

  it("read the answer by its numbers, also inside a code block, and leave out what is missing", () => {
    expect(parseTitles('```json\n[{"n":2,"title":"\\"B\\""},{"n":1,"title":"A."},{"n":9,"title":"X"},{"n":3}]\n```', 3)).toEqual(["A", "B", null]);
    expect([parseTitles("sorry", 1), parseTitles('[{"n":1,"ti', 1)]).toEqual([[null], [null]]);
  });
});

describe("what is kept", () => {
  it("is a title of its own beside the metadata, in the app's state and nowhere else", () => {
    const before = JSON.stringify(ITEMS[0].record);
    expect([creativeTitleOf(ITEMS[0]), creativeTitleOf(ITEMS[2])]).toEqual([null, "Garden icons"]);
    saveCreativeTitles([[ITEMS[0], " Bookkeeping Icons. "], [ITEMS[1], LONG]]);
    expect([creativeTitleOf(ITEMS[0]), creativeTitleOf(ITEMS[1])]).toEqual(["Bookkeeping Icons", null]);
    expect(JSON.parse(localStorage.getItem(CREATIVE_TITLES_KEY)!)).toEqual({ v: 1, titles: { [ITEMS[0].id]: { title: "Bookkeeping Icons", of: LONG } } });
    expect(JSON.stringify(ITEMS[0].record)).toBe(before);
    saveCreativeTitles([[ITEMS[0], ""]]);
    expect(getCreativeTitles()).toEqual({});
  });

  it("no longer counts when the metadata title is another one", () => {
    saveCreativeTitles([[ITEMS[0], "Bookkeeping Icons"]]);
    expect(withoutCreativeTitle([titled(ITEMS[0], `${LONG} two`), ITEMS[0]]).map((i) => i.record.metadata!.title)).toEqual([`${LONG} two`]);
  });

  it("loses only a damaged entry", () => {
    expect(parseCreativeTitles(JSON.stringify({ v: 1, titles: { a: { title: "Fine", of: "x" }, b: { title: LONG, of: "x" }, c: 5, d: { title: "No origin" } } }))).toEqual({ a: { title: "Fine", of: "x" } });
    expect([parseCreativeTitles("{broken"), parseCreativeTitles(null)]).toEqual([{}, {}]);
  });
});

describe("asking Gemini", () => {
  it("asks once for the long ones only, in words, and keeps what comes back", async () => {
    const g = gemini(answer("Bookkeeping Icons", "Spring Garden Icons"));
    expect(await writeCreativeTitles(ITEMS)).toEqual({ made: 2, reason: null });
    expect(ITEMS.map((i) => creativeTitleOf(i))).toEqual(["Bookkeeping Icons", "Spring Garden Icons", "Garden icons"]);
    expect([g.asked.length, g.asked[0].includes("inlineData"), g.asked[0].includes("3. ")]).toEqual([1, false, false]);
    expect(await writeCreativeTitles(ITEMS)).toEqual({ made: 0, reason: null });
    expect(g.asked).toHaveLength(1);
  });

  it("asks once more for one that is still too long, then cuts it at a word", async () => {
    const g = gemini(answer(`${LONG} for tax`, "Spring Garden Icons"), answer(LONG));
    expect(await writeCreativeTitles(ITEMS)).toEqual({ made: 2, reason: null });
    expect([g.asked.length, /At most 28 characters/.test(g.asked[1]), g.asked[1].includes("2. ")]).toEqual([2, true, false]);
    expect(creativeTitleOf(ITEMS[0])).toBe("Accounting and bookkeeping line icon");
  });

  it("pays for nothing twice when two ask at the same time", async () => {
    const g = gemini(answer("Bookkeeping Icons", "Spring Garden Icons"), answer("Other", "Another"));
    await Promise.all([writeCreativeTitles(ITEMS), writeCreativeTitles(ITEMS)]);
    expect([g.asked.length, creativeTitleOf(ITEMS[0])]).toEqual([1, "Bookkeeping Icons"]);
  });

  it("says why there is none: no key, a refusal, an answer without it", async () => {
    const g = gemini(401, answer("Bookkeeping Icons"));
    expect(await writeCreativeTitles(ITEMS)).toEqual({ made: 0, reason: expect.stringMatching(/^Gemini did not answer: /) });
    expect(await writeCreativeTitles(ITEMS)).toEqual({ made: 1, reason: expect.stringMatching(/no title for it/) });
    key = null;
    expect(await writeCreativeTitles(ITEMS)).toEqual({ made: 0, reason: expect.stringMatching(/no Gemini key/) });
    expect(g.asked).toHaveLength(2);
  });
});

const planOf = (items: ExportedItem[]) => buildStockUploadPlan({ items, checkedIds: items.map((i) => i.id), presets: [CREATIVE_PRESET], checkedTargets: [CREATIVE_ID], formats: CREATIVE_OPTIONS[CREATIVE_ID].formats, targetOptions: CREATIVE_OPTIONS });

describe("the upload", () => {
  const send = (items: ExportedItem[]) => executeStockUploadBatch(planOf(items), { root: folderOf(items), bridgeUrl: "http://127.0.0.1:1", signal: new AbortController().signal, loadCreds: async () => { throw new Error("no password is asked for"); } });

  it("has the short titles written first, and sends them; the long one stays for search engines", async () => {
    const g = gemini(answer("Bookkeeping Icons", "Spring Garden Icons"));
    expect(await send(ITEMS)).toMatchObject({ failedFiles: 0 });
    expect(g.starts[0].products.map((p: any) => [p.title, p.seo.title])).toEqual([["Bookkeeping Icons", LONG], ["Spring Garden Icons", "Garden tools and plants for spring and summer"], ["Garden icons", "Garden icons"]]);
  });

  it("leaves out an item without a short title, says why, and sends the others", async () => {
    key = null;
    const g = gemini();
    await send(ITEMS);
    expect(g.starts[0].products.map((p: any) => p.title)).toEqual(["Garden icons"]);
    expect(getStockHistory()[ITEMS[0].id][CREATIVE_ID]).toMatchObject({ status: "failed", error: expect.stringMatching(/longer than 36 characters.*no Gemini key/) });
  });
});

describe("on the screen", () => {
  let host: HTMLDivElement, root: Root;
  const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const field = (item: ExportedItem) => byId(`stock-creative-title-${item.id}`) as HTMLInputElement;
  const type = (el: HTMLInputElement, value: string) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const click = async (id: string) => { await act(async () => { byId(id)!.click(); await new Promise((r) => { setTimeout(r, 20); }); }); };
  beforeEach(() => { host = document.createElement("div"); document.body.append(host); root = createRoot(host); });
  afterEach(async () => { await act(async () => { root.unmount(); }); host.remove(); });

  it("the row's field keeps what fits, counts, and says when it is too long", async () => {
    const [item] = ITEMS;
    await act(async () => { root.render(<CreativeTitleField item={item} />); });
    expect([field(item).value, byId(`stock-creative-title-count-${item.id}`)!.textContent]).toEqual(["", "0 / 36"]);
    await type(field(item), "Bookkeeping Icons");
    expect([creativeTitleOf(item), byId(`stock-creative-title-count-${item.id}`)!.textContent]).toEqual(["Bookkeeping Icons", "17 / 36"]);
    await type(field(item), LONG);
    expect([creativeTitleOf(item), field(item).value, /Too long, not kept/.test(host.textContent!)]).toEqual(["Bookkeeping Icons", LONG, true]);
    gemini(answer("Tax & Bookkeeping Icons"));
    await click(`stock-creative-title-write-${item.id}`);
    expect([field(item).value, creativeTitleOf(item)]).toEqual(["Tax & Bookkeeping Icons", "Tax & Bookkeeping Icons"]);
  });

  const confirm = (items = ITEMS) => act(async () => { root.render(<CreativeRunNote plan={planOf(items)} />); await new Promise((r) => { setTimeout(r, 20); }); });
  const text = (id: string) => byId(id)?.textContent ?? null;

  it("the confirmation has the short titles written by itself, once, and shows them", async () => {
    const g = gemini(answer("Bookkeeping Icons", "Spring Garden Icons"), answer("Never asked", "Never asked"));
    await act(async () => { root.render(<CreativeRunNote plan={planOf(ITEMS)} />); });
    await confirm();
    expect([text("stock-creative-titles-missing"), ITEMS.map((i) => field(i).value)]).toEqual([null, ["Bookkeeping Icons", "Spring Garden Icons", "Garden icons"]]);
    await type(field(ITEMS[0]), ""); await confirm();
    expect([g.asked.length, field(ITEMS[0]).value]).toEqual([1, ""]);
  });

  it("the confirmation says so while Gemini writes, and asks nothing when every title fits", async () => {
    let reply = (_: Response) => {};
    const answered = new Promise<Response>((resolve) => { reply = resolve; }), asked = vi.fn(() => answered);
    vi.stubGlobal("fetch", asked);
    await confirm([ITEMS[2]]);
    expect([asked.mock.calls.length, text("stock-creative-titles-missing"), field(ITEMS[2])]).toEqual([0, null, null]);
    await act(async () => { root.render(<CreativeRunNote key="two" plan={planOf(ITEMS)} />); await new Promise((r) => { setTimeout(r, 20); }); });
    expect([asked.mock.calls.length, text("stock-creative-titles-missing")]).toEqual([1, expect.stringMatching(/Gemini is writing 2 short titles.*title and keywords, no picture/)]);
    expect(byId("stock-creative-titles-write")).toBeNull();
    await type(field(ITEMS[0]), "My Own Icons");
    await act(async () => { reply(new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: answer("Bookkeeping Icons", "Spring Garden Icons") }] }, finishReason: "STOP" }] }))); await new Promise((r) => { setTimeout(r, 20); }); });
    expect([creativeTitleOf(ITEMS[0]), creativeTitleOf(ITEMS[1])]).toEqual(["My Own Icons", "Spring Garden Icons"]);
  });

  it("the confirmation says why none could be written, and tries again when asked", async () => {
    key = null;
    await confirm();
    expect([text("stock-creative-titles-said"), text("stock-creative-titles-missing")]).toEqual([expect.stringMatching(/no Gemini key is saved/), expect.stringMatching(/2 titles are longer than 36 characters/)]);
    key = "a stand-in key"; gemini(answer("Bookkeeping Icons", "Spring Garden Icons"));
    await click("stock-creative-titles-write");
    expect([text("stock-creative-titles-said"), text("stock-creative-titles-missing"), creativeTitleOf(ITEMS[0])]).toEqual([null, null, "Bookkeeping Icons"]);
  });
});
