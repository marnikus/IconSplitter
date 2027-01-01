// @vitest-environment happy-dom
// svg_builder_names_by_text.test.tsx — a sheet that gets its text gets its file name too, and its finished files take both,
// without a click (2027-01-01, docs/current/sor/upload-auto-name.md). The app and the real database code: helpers/sheetapp.tsx.
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MANDATORY_TAGS } from "../src/lib/upload/meta";
import { buildUploadName } from "../src/lib/upload/uploadname";
import { editTiming } from "../src/library/filefollow";
import { namedByText, namedOnArrival } from "../src/svgBuilder/textnames";
import { recordSiteUploadStatus, resetStockHistory } from "../src/stockupload/historystore";
import { saveGeminiKey } from "../src/upload/keystore";
import { getUploadName } from "../src/upload/uploadnamestore";
import { board, boardsNow, db, packages, press, q, reopen, rowOf, sentFiles, sheetApp, text, until } from "./helpers/sheetapp";
import { settle, waitUntil } from "./helpers/quiet";

vi.mock("../src/batch/store", async (importOriginal) => ({ ...await importOriginal<typeof import("../src/batch/store")>(), saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) }));

const words = (what: string) => ({ title: `Set of assorted ${what} icons`, description: `Providing clear ${what} symbols for pages with fog cloud sun rain snow wind`, tags: [...MANDATORY_TAGS, "fog", "cloud", "rain"] });
const FIRST = words("weather"), SECOND = words("forecast");
type Text = typeof FIRST;
const type = async (id: string, value: string) => { const el = q(id) as HTMLInputElement; await act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value); el.dispatchEvent(new Event("input", { bubbles: true })); }); };
let answers: Text[], asked: number;
/** ✦ Generate (or ↻ Regenerate) on the row; the AI is played. */
async function generate(id: string, t: Text): Promise<void> {
  answers.push(t);
  await press(`builder-artboard-regen-${id}`); await press("builder-artboards-meta-confirm");
  await waitUntil(() => q("builder-artboards-meta-dialog") === null, "the answer came");
}
type Package = { id: string; stem: string; record: { metadata: { title: string } | null } };
const packageOf = async (id: string) => ((await db.post("/library/packages/list")).packages as Package[]).find((p) => p.id === id);
const taken = (id: string, name: string, t: Text) => until(async () => { const p = await packageOf(id); return p?.stem === name && p.record.metadata?.title === t.title; }, `the files of ${id} as ${name}`);

vi.mock("../src/svgBuilder/metaimagefor", () => ({ iconsImageFor: async () => ({ ok: true, dataUrl: "data:image/png;base64,iVBORw0KGgo=" }) }));
const answerOf = (t: Text) => `Title 1: a\nTitle 2: b\nTitle-Artboard: weather icons asset\nTitle: ${t.title}\nDescription: ${t.description}\nTags: ${t.tags.join(", ")}`;

describe("on 🗄 Database a sheet with a text has its name, and its files have both", () => {
  sheetApp();
  beforeEach(async () => {
    answers = []; asked = 0; resetStockHistory(); editTiming.quietMs = 60;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (!String(url).includes("generativelanguage")) return db.fetch(url, init);
      asked += 1;
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: answerOf(answers.shift()!) }] }, finishReason: "STOP" }] }), { status: 200 });
    });
    await saveGeminiKey(`AIza${"x".repeat(35)}`);
    await reopen("tab-svg-builder");
    await press("builder-template-check-tpl-pair"); await press("builder-template-check-tpl-one");
    await waitUntil(() => q("builder-artboard-both") !== null && q("builder-artboard-lone") !== null, "the sheets are listed");
    db.calls.length = 0;
  });

  it("generated: named at once, its finished files are saved with both, and nothing else is sent", async () => {
    await generate("both", FIRST);
    await taken("both", buildUploadName(FIRST), FIRST);
    await waitUntil(() => text("builder-db-both") === "✓ In DB", "the row says so");
    await until(async () => (await boardsNow()).both.uploadName === buildUploadName(FIRST), "the name is kept with the sheet");
    expect([getUploadName("both"), sentFiles(), asked]).toEqual([buildUploadName(FIRST), ["both"], 1]);
  }, 40_000);

  it("edited by the user: typing changes nothing in the files, ✓ Accept renames them", async () => {
    await generate("both", FIRST);
    await taken("both", buildUploadName(FIRST), FIRST);
    await press("builder-artboard-both");
    await waitUntil(() => (q("upload-meta-title-both") as HTMLInputElement | null)?.value === FIRST.title, "its text");
    await type("upload-meta-title-both", SECOND.title);
    await settle(900);
    expect(await packageOf("both")).toMatchObject({ stem: buildUploadName(FIRST), record: { metadata: { title: FIRST.title } } });
    await press("upload-meta-accept-both");
    await taken("both", buildUploadName({ ...FIRST, title: SECOND.title }), { ...FIRST, title: SECOND.title });
  }, 40_000);

  it("a single artboard as well; one a stock already has keeps its name and gets the text", async () => {
    await generate("lone", FIRST);
    await taken("lone", buildUploadName(FIRST), FIRST);
    recordSiteUploadStatus("lone", "adobe-stock", { status: "uploaded", formats: [], uploadedAt: "2026-12-30T10:00:00.000Z", error: null });
    await generate("lone", SECOND);
    await taken("lone", buildUploadName(FIRST), SECOND);
  }, 40_000);

  it("one that never was finished gets its name and no files", async () => {
    await generate("other", FIRST);
    await until(async () => (await boardsNow()).other.uploadName === buildUploadName(FIRST), "its name");
    await settle(800);
    expect([await packages(), sentFiles(), text("builder-db-other")]).toEqual([["both", "lone"], [], "Not in DB · save"]);
  }, 30_000);

  it("one that came with its text from outside the app is named when the list is read", async () => {
    const metadata = { ...FIRST, state: "accepted" as const, validation: { ok: true, errors: [], warnings: [] }, fingerprint: "t" };
    await db.post("/library/artboards/put", { items: [rowOf({ ...board("both", ["apple", "bread"]), metadata })] });
    await reopen("tab-svg-builder");
    await taken("both", buildUploadName(FIRST), FIRST);
  }, 30_000);
});

describe("the names a list of sheets gets", () => {
  const meta = (t: Text, state: "accepted" | "draft" = "accepted") => ({ ...t, state, validation: null, fingerprint: "f" }) as never;
  const a = board("a", ["apple"]), lists = (artboards: ReturnType<typeof board>[]) => ({ artboards, templates: [] });
  it("only a new text changes a name; a draft names the sheet already", () => {
    const had = { ...a, metadata: meta(FIRST), uploadName: buildUploadName(FIRST) };
    expect(namedByText(lists([had]), [{ ...had, name: "b", metadata: meta(FIRST) }])).toMatchObject([{ name: "b", uploadName: buildUploadName(FIRST) }]);
    expect(namedByText(lists([had]), [{ ...had, metadata: meta(SECOND, "draft") }])).toMatchObject([{ uploadName: buildUploadName(SECOND) }]);
  });
  it("a name typed by the user stays; nothing to do is no new list", () => {
    const typed = { ...a, metadata: meta(FIRST), uploadName: "My_own_name" };
    expect(namedByText(lists([typed]), [{ ...typed, metadata: meta(SECOND) }])[0].uploadName).toBe("My_own_name");
    expect([namedOnArrival(lists([typed, a])), namedOnArrival(lists([{ ...a, metadata: meta(FIRST, "draft") }]))]).toEqual([null, null]);
  });
});
