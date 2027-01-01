// @vitest-environment happy-dom
// upload_names_by_text.test.tsx — an icon that gets its text gets its file name too, and on 🗄 Database its finished files take
// both, without a click (2027-01-01, docs/current/sor/upload-auto-name.md). The app and the real database code: helpers/uploadapp.tsx.
import { describe, expect, it, vi } from "vitest";
import { sha256HexText } from "../src/lib/upload/hash";
import { recordSiteUploadStatus } from "../src/stockupload/historystore";
import { rememberMeta } from "../src/upload/metacache";
import { textSaveTiming } from "../src/upload/textsave";
import { getUploadName, setUploadName } from "../src/upload/uploadnamestore";
import { ai, answer, click, db, files, filesOf, FIRST, generate, icon, idOf, MADE, named, nameOf, packageOf, q, render, SECOND, sent, start, SVG, text, type, uploadApp } from "./helpers/uploadapp";
import { settle, waitUntil } from "./helpers/quiet";

vi.mock("../src/batch/store", async (importOriginal) => ({ ...await importOriginal<typeof import("../src/batch/store")>(), saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) }));

describe("on 🗄 Database an icon with a text has its name, and its files have both", () => {
  uploadApp();
  it("generated: the files are saved with the text under its name; nothing else is clicked, no second request is made", async () => {
    await db.post("/library/packages/put", { items: [await files("cat"), await files("dog")] });
    ai.answers = [answer(FIRST)];
    await start("cat", "dog");
    db.calls.length = 0;
    await generate("gen", "cat");
    await named("cat", nameOf(FIRST));
    expect((await packageOf("cat")).record).toMatchObject({ uploadName: nameOf(FIRST), metadata: { state: "accepted", title: FIRST.title } });
    expect((await filesOf("cat")).svg).toContain(FIRST.title);
    expect([getUploadName(idOf("cat")), (await packageOf("dog")).stem, sent(), ai.asked]).toEqual([nameOf(FIRST), "dog", [idOf("cat")], 1]);
  }, 30_000);

  it("generated anew: the name follows the text; one the user typed stays, and so does one a stock already has — their files get the new text", async () => {
    await db.post("/library/icons/put", { icons: [icon("owl")] });
    await db.post("/library/packages/put", { items: [await files("cat", FIRST, nameOf(FIRST)), await files("dog", FIRST, "My_own_name"), await files("owl", FIRST, nameOf(FIRST))] });
    setUploadName(idOf("dog"), "My_own_name", "dog");
    recordSiteUploadStatus(idOf("owl"), "adobe-stock", { status: "uploaded", formats: [], uploadedAt: MADE, error: null });
    await start("cat", "dog", "owl");
    for (const [n, name] of [["cat", nameOf(SECOND)], ["dog", "My_own_name"], ["owl", nameOf(FIRST)]] as const) {
      ai.answers = [answer(SECOND)];
      await generate("regen", n);
      for (const end = Date.now() + 9000; (await packageOf(n)).record.metadata?.title !== SECOND.title;) { if (Date.now() > end) throw new Error(`${n} never got the text`); await settle(60); }
      await named(n, name);
    }
  }, 60_000);

  it("files that lost their text, but not the name it gave them: the icon still has the old text, so the name follows the new one", async () => {
    await db.post("/library/icons/put", { icons: ["cat", "dog"].map((n) => ({ ...icon(n), title: FIRST.title, description: FIRST.description })) });
    await db.post("/library/packages/put", { items: [await files("cat", null, nameOf(FIRST)), await files("dog", null, "My_own_name")] });
    for (const [n, name] of [["cat", nameOf(FIRST)], ["dog", "My_own_name"]]) setUploadName(idOf(n), name, n);
    await start("cat", "dog");
    for (const [n, name] of [["cat", nameOf(SECOND)], ["dog", "My_own_name"]]) {
      ai.answers = [answer(SECOND)];
      await generate("gen", n);
      for (const end = Date.now() + 9000; (await packageOf(n)).record.metadata?.title !== SECOND.title;) { if (Date.now() > end) throw new Error(`${n} never got the text`); await settle(60); }
      await named(n, name);
    }
  }, 60_000);

  it("a text edited and accepted by the user names the files as well", async () => {
    await db.post("/library/packages/put", { items: [await files("cat", FIRST, nameOf(FIRST)), await files("dog")] });
    await start("cat", "dog");
    await click(`upload-row-${idOf("cat")}`);
    await waitUntil(() => (q(`upload-meta-title-${idOf("cat")}`) as HTMLInputElement | null)?.value === FIRST.title, "its text");
    await type(`upload-meta-title-${idOf("cat")}`, SECOND.title);
    expect((await packageOf("cat")).stem).toBe(nameOf(FIRST)); // typing alone renames nothing
    await click(`upload-meta-accept-${idOf("cat")}`);
    await named("cat", nameOf({ ...FIRST, title: SECOND.title }));
  }, 30_000);

  it("a text that was there before, without a name: named when the list is read; an icon without text keeps the working name", async () => {
    await db.post("/library/packages/put", { items: [await files("cat", FIRST), await files("dog")] });
    await start("cat", "dog");
    await named("cat", nameOf(FIRST));
    await settle(300);
    expect([(await packageOf("dog")).stem, sent(), ai.asked]).toEqual(["dog", [idOf("cat")], 0]);
  }, 30_000);

  it("the first files of an approved icon carry the name of its text, whatever tab is open", async () => {
    rememberMeta(`sha256:${await sha256HexText(SVG("cat"))}`, { state: "accepted", meta: FIRST });
    await render();
    await click("tab-svg-builder");
    for (const end = Date.now() + 9000; await packageOf("cat") === undefined;) { if (Date.now() > end) throw new Error("no files"); await settle(60); }
    expect([(await packageOf("cat")).stem, (await packageOf("cat")).record.uploadName]).toEqual([nameOf(FIRST), nameOf(FIRST)]);
  }, 30_000);

  it("✕ Cancel keeps what was accepted until then, in the files too", async () => {
    await db.post("/library/packages/put", { items: [await files("cat"), await files("dog")] });
    await start("cat", "dog");
    const play = globalThis.fetch;
    let n = 0;
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => (String(url).includes("generativelanguage") && ++n === 2
      ? new Promise<Response>((_ok, no) => { init?.signal?.addEventListener("abort", () => no(new DOMException("aborted", "AbortError"))); }) : play(url, init)));
    ai.answers = [answer(FIRST)];
    await click(`upload-check-${idOf("cat")}`); await click(`upload-check-${idOf("dog")}`);
    await click("upload-meta-selected"); await click("upload-meta-confirm");
    const has = () => ["cat", "dog"].filter((name) => text(`upload-meta-cell-${idOf(name)}`).includes("accepted"));
    await waitUntil(() => n === 2 && has().length === 1, "one answer came, one is awaited", 8000);
    await click("upload-cancel-run");
    const [cat, other] = has()[0] === "cat" ? ["cat", "dog"] : ["dog", "cat"];
    await named(cat, nameOf(FIRST));
    expect((await packageOf(other)).stem).toBe(other);
  }, 40_000);

  it("many in one run are saved while it goes on, not only at its end: the app remembers 512 texts", async () => {
    Object.assign(textSaveTiming, { group: 1, waitMs: 0 });
    await db.post("/library/packages/put", { items: [await files("cat"), await files("dog")] });
    await start("cat", "dog");
    let free: () => void = () => undefined;
    const held = new Promise<void>((r) => { free = r; }), play = globalThis.fetch;
    let n = 0;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => { if (String(url).includes("generativelanguage") && ++n === 2) await held; return play(url, init); });
    ai.answers = [answer(FIRST), answer(FIRST)];
    await click(`upload-check-${idOf("cat")}`); await click(`upload-check-${idOf("dog")}`);
    await click("upload-meta-selected"); await click("upload-meta-confirm");
    const stems = async () => [(await packageOf("cat")).stem, (await packageOf("dog")).stem];
    for (const end = Date.now() + 9000; !(await stems()).includes(nameOf(FIRST));) { if (Date.now() > end) throw new Error(`none saved: ${await stems()}`); await settle(60); }
    expect((await stems()).filter((s) => s === nameOf(FIRST))).toHaveLength(1); // the other answer has not come
    free();
    await named("cat", nameOf(FIRST)); await named("dog", nameOf(FIRST));
  }, 40_000);
});
