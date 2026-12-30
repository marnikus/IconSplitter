// @vitest-environment happy-dom
// Products on Creative Market, one per artboard, with the real in-page steps over the
// stand-in page: what ends up on the site, and what happens when something goes wrong.

import { afterEach, describe, expect, it } from "vitest";
import { runCreative, type CreativeProgress, type CreativeResult, type CreativeWant } from "../tools/bridge/creativeweb/flow.mjs";
import { fakeProduct, FORM, type CreativeFlags } from "./fixtures/creativeweb/fakestate.mjs";
import { FAST, localCreative } from "./fixtures/creativeweb/localpage";

afterEach(() => { document.body.innerHTML = ""; });

const run = async (flags: CreativeFlags = {}, patch: Partial<CreativeWant> = {}, options = {}) => {
  const local = localCreative(flags), seen: CreativeProgress[] = [];
  const result: CreativeResult = await runCreative(local.page, { products: [fakeProduct()], form: FORM, publish: false, ...patch }, { ...FAST, onProgress: (p: CreativeProgress) => { seen.push(p); }, ...options });
  return { ...local, result, seen };
};
const LISTED = {
  category: "Icons", subcategory: "Outline", title: "Healthy food icons 1", ai: false, seoTitle: "Healthy food icons 1", seoText: "Concepts of healthy natural nutrition.",
  text: "Concepts of healthy natural nutrition. Basket apple banana pear & lemon\nIncluded files: SVG, EPS and JPG in one ZIP.",
  prices: { Personal: "14", Commercial: "17", "Extended Commercial": "56" }, properties: ["Layered", "Dimensions", "DPI", "Vector"], values: { Dimensions: "5500x3000", DPI: "72" },
  tags: ["icons", "vector", "banana"], gallery: ["food-1.jpg", "food-1_white.jpg"], sale: "food-1.zip",
};

describe("a product", () => {
  it("is filled in completely and saved as a draft", async () => {
    const { result, site, seen } = await run();
    expect(result).toMatchObject({ ok: true, publish: false, submitted: 1, stuck: [], products: [{ id: "item-1", state: "draft", path: "/account/products/edit/1001", note: "", unknownTags: ["Harvest"], leftTags: [] }] });
    expect(site.drafts).toEqual([expect.objectContaining(LISTED)]);
    expect(site.published).toEqual([]);
    expect(new Set(seen.map((p) => p.phase))).toEqual(new Set(["opening", "loading", "form", "tags", "files", "saving"]));
    expect(seen.find((p) => p.phase === "tags")).toMatchObject({ round: 1, total: 1, name: "Healthy food icons 1" });
  });

  it("has its own price: two sheets of one run cost differently", async () => {
    const other = { Personal: 9, Commercial: 12, "Extended Commercial": 40 };
    const { result, site } = await run({}, { products: [fakeProduct(1, { prices: other }), fakeProduct(2)], publish: true });
    expect([result.submitted, site.published.map((p) => p.prices)]).toEqual([2, [{ Personal: "9", Commercial: "12", "Extended Commercial": "40" }, LISTED.prices]]);
  });

  it("waits for a picture that is still an empty box, also a slow one, before it saves", async () => {
    const { result, site } = await run({ pictureTakes: 200 }, { publish: true });
    expect(result.products).toMatchObject([{ state: "published", note: "" }]);
    expect(site.published[0].gallery).toEqual(["food-1.jpg", "food-1_white.jpg"]);
  });

  it("is not put on sale without its second picture: it stays a draft and says so", async () => {
    for (const lostPicture of [1, 2]) {
      const short = { firstMs: 60, lostMs: 120, pictureMs: 120, againMs: 30 };
      const { result, site } = await run({ lostPicture }, { publish: true }, short), draft = await run({ lostPicture }, {}, short);
      expect(result.products).toMatchObject([{ state: "draft", note: "Creative Market did not publish it: Please wait for all images to finish uploading." }]);
      expect([site.published, site.drafts.length]).toEqual([[], 1]);
      expect(draft.result.products).toMatchObject([{ state: "draft", note: expect.stringMatching(/preview picture did not arrive.*add it there by hand/) }]);
    }
  });

  it("has both pictures there before the first tag, the one as it is first", async () => {
    const { site } = await run({ pictureTakes: 40 }, { publish: true });
    expect(site.notes.filter((note, k, all) => note !== all[k - 1])).toEqual(["picture", "search"]);
    expect(site.notes.filter((note) => note === "picture")).toHaveLength(2);
    expect(site.published[0].gallery).toEqual(["food-1.jpg", "food-1_white.jpg"]);
  });

  it("does not stand still when it cannot recognize the pictures: the site counts them and says when they are finished", async () => {
    const { result, site } = await run({ unseen: true, pictureTakes: 200 }, { publish: true }, { firstMs: 60, settleMs: 40 });
    expect(result.products).toMatchObject([{ state: "published", note: "" }]);
    expect(site.published[0].gallery).toHaveLength(2);
    expect(result.outline).toMatch(/^# picture 1\n[\s\S]*# picture 2\n[\s\S]*# before the end\n/);
    expect(result.outline).not.toMatch(/food-1|Drag or click/);
  });

  it("presses Publish again when the site still works on a picture, until it takes it", async () => {
    const { result, site } = await run({ pictureTakes: 900, looksReady: true }, { publish: true }, { againMs: 40, pictureMs: 4000 });
    expect(result).toMatchObject({ ok: true, products: [{ state: "published", note: "" }] });
    expect(site.published.map((p) => p.gallery)).toEqual([["food-1.jpg", "food-1_white.jpg"]]);
    expect(site.notes.filter((note) => note === "too early").length).toBeGreaterThan(1);
  });

  it("stays a draft, with the site's sentence, when a picture is never finished", async () => {
    const { result, site } = await run({ lostPicture: 2, looksReady: true }, { publish: true }, { againMs: 30, pictureMs: 150 });
    expect(result.products).toMatchObject([{ state: "draft", note: "Creative Market did not publish it: Please wait for all images to finish uploading." }]);
    expect([site.published, site.drafts.length]).toEqual([[], 1]);
  });

  it("takes a pop-up with the good news for what it is, not for a question", async () => {
    const { result } = await run({ news: "Congratulations! Your product is now live." }, { publish: true });
    expect(result).toMatchObject({ ok: true, asked: [], products: [{ state: "published" }] });
  });

  it("does not say that it is on sale when the site only kept it, and goes on with the next", async () => {
    const { result } = await run({ staysOpen: true }, { publish: true, products: [fakeProduct(1), fakeProduct(2)] }, { saveMs: 60 });
    const kept = { state: "draft", path: "/account/products/edit/2001", note: expect.stringMatching(/did not say that it is on sale/) };
    expect(result).toMatchObject({ ok: true, products: [kept, kept] });
  });

  it("is published when that is asked for, one artboard after the other", async () => {
    const { result, site, calls } = await run({}, { publish: true, products: [fakeProduct(1), fakeProduct(2)] });
    expect(result).toMatchObject({ ok: true, submitted: 2, products: [{ state: "published" }, { id: "item-2", state: "published" }] });
    expect(site.published.map((p) => [p.title, p.sale])).toEqual([["Healthy food icons 1", "food-1.zip"], ["Healthy food icons 2", "food-2.zip"]]);
    expect([site.drafts, calls.filter((c) => c === "open")]).toEqual([[], ["open", "open"]]);
  });

  it("stays a draft when the site does not publish it, with the site's words", async () => {
    const { result, site } = await run({ refusePublish: "Please add 3 preview images" }, { publish: true });
    expect(result).toMatchObject({ ok: true, submitted: 1, products: [{ state: "draft", note: "Creative Market did not publish it: Please add 3 preview images" }] });
    expect(site.drafts).toHaveLength(1);
  });

  it("does not take a refusal in a small note for good news", async () => {
    const refusePublish = "Please add a tag before you publish";
    const { result } = await run({ refusePublish, saysInToast: true }, { publish: true });
    expect(result.products).toMatchObject([{ state: "draft", note: `Creative Market did not publish it: ${refusePublish}` }]);
  });

  it("is not published without a tag: the site wants one", async () => {
    const { result, site } = await run({}, { publish: true, products: [fakeProduct(1, { tags: ["harvest"] })] });
    expect(result.products[0]).toMatchObject({ state: "draft", note: expect.stringMatching(/none of its keywords/), unknownTags: ["harvest"] });
    expect(site.published).toEqual([]);
  });

  it("names the keywords that no longer fit", async () => {
    const { result } = await run({ maxTags: 2 });
    expect(result.products[0]).toMatchObject({ state: "draft", leftTags: ["banana", "Harvest"] });
  });

  it("gets its description typed when the editor takes no paste", async () => {
    const { result, site } = await run({ noPaste: true });
    expect(result.ok).toBe(true);
    expect(site.drafts[0].text).toContain("Basket apple banana pear & lemon Included files");
  });
});

describe("what goes wrong", () => {
  it("leaves out a product whose file is refused and goes on with the next", async () => {
    const flags: CreativeFlags = { refuseFile: "sale" };
    const { result, site } = await run(flags, { products: [fakeProduct(1), fakeProduct(2)] }, { onProgress: (p: CreativeProgress) => { if (p.round === 2) delete flags.refuseFile; } });
    expect(result).toMatchObject({ ok: true, submitted: 1, stuck: [{ id: "item-1", name: "Healthy food icons 1" }], products: [{ state: "failed", note: expect.stringMatching(/did not take a file: .*not supported/) }, { state: "draft" }] });
    expect(site.drafts.map((d) => d.title)).toEqual(["Healthy food icons 2"]);
  });

  it("ends after three in a row: then the page has changed", async () => {
    const products = [1, 2, 3, 4].map((n) => fakeProduct(n));
    const { result, site } = await run({}, { products, form: { ...FORM, subcategory: "Neon" } }, { stepMs: 30 });
    expect(result).toMatchObject({ ok: false, code: "page", reason: expect.stringMatching(/3 products in a row.*no subcategory “Neon”/), submitted: 0 });
    expect([result.products.map((p) => p.state), site.drafts]).toEqual([["failed", "failed", "failed"], []]);
  });

  it("ends when nobody can tell whether a product was saved: a second try could make it twice", async () => {
    const { result, site } = await run({ silent: true }, { products: [fakeProduct(1), fakeProduct(2)] }, { saveMs: 60 });
    expect(result).toMatchObject({ ok: false, code: "page", reason: expect.stringMatching(/not known whether/), submitted: 0, products: [{ id: "item-1", state: "unknown" }] });
    expect(site.drafts).toHaveLength(1);
  });

  it("does not claim that a product was not saved when it is stopped right after the press", async () => {
    const stop = new AbortController(), local = localCreative({ silent: true });
    const page = { ...local.page, save: async () => { const pressed = await local.page.save(); stop.abort(); return pressed; } };
    const result = await runCreative(page, { products: [fakeProduct()], form: FORM, publish: false }, { ...FAST, signal: stop.signal });
    expect(result).toMatchObject({ ok: false, code: "cancelled", submitted: 0, products: [{ id: "item-1", title: "Healthy food icons 1", state: "unknown", note: expect.stringMatching(/not known whether/) }] });
  });

  it("says what the site has against a title, and saves nothing", async () => {
    const { result, site } = await run({}, { products: [fakeProduct(1, { title: "Accounting and bookkeeping line icon collection" }), fakeProduct(2)] });
    expect(result.products).toMatchObject([{ state: "failed", note: "Creative Market does not take the title: Product title is too long. (47 / 36 characters)" }, { state: "draft" }]);
    expect(site.drafts.map((d) => d.title)).toEqual(["Healthy food icons 2"]);
  });

  it("knows that nothing was saved when the site had a complaint before the press and stayed still", async () => {
    const local = localCreative({ silent: true }), read = local.page.read;
    const page = { ...local.page, read: async () => { const r = await read(); return r === null ? null : { ...r, problems: "Dimensions are too large" }; } };
    const result = await runCreative(page, { products: [fakeProduct()], form: FORM, publish: false }, { ...FAST, saveMs: 60 });
    expect(result.products).toMatchObject([{ state: "failed", note: "Creative Market did not save it: Dimensions are too large" }]);
  });

  it("says why a draft was not saved", async () => {
    const { result } = await run({ refuseSave: "Title is too long" });
    expect(result).toMatchObject({ ok: true, submitted: 0, products: [{ state: "failed", note: "Creative Market did not save it: Title is too long" }] });
  });

  it("stops at Cancel and keeps what was made", async () => {
    const stop = new AbortController();
    const { result, site } = await run({}, { products: [fakeProduct(1), fakeProduct(2)] }, { signal: stop.signal, onProgress: (p: CreativeProgress) => { if (p.submitted === 1) stop.abort(); } });
    expect(result).toMatchObject({ ok: false, code: "cancelled", submitted: 1, products: [{ id: "item-1", state: "draft" }] });
    expect(site.drafts).toHaveLength(1);
  });
});

describe("the person", () => {
  it("signs in; then the editor is opened again", async () => {
    const { result, seen, calls } = await run({ signedOutLoads: 1 }, {}, { onProgress: undefined, ...signIn() });
    expect(result).toMatchObject({ ok: true, submitted: 1 });
    expect([seen, calls.filter((c) => c === "open").length]).toEqual([[], 2]);
  });

  it("is waited for until the time is over", async () => {
    const { result } = await run({ signedOutLoads: 99 }, {}, { loginMs: 60 });
    expect(result).toMatchObject({ ok: false, code: "auth", products: [], reason: expect.stringMatching(/nobody signed in to Creative Market/) });
  });

  it("answers a question the robot does not know, and it is told", async () => {
    const yes = setInterval(() => { document.querySelector<HTMLElement>('[data-testid="ask-yes"]')?.click(); }, 30);
    const { result, seen } = await run({ ask: "Publish now?" }, { publish: true });
    clearInterval(yes);
    expect(result).toMatchObject({ ok: true, products: [{ state: "published" }], asked: [{ text: "Publish now?", buttons: [{ text: "Yes" }] }] });
    expect(seen.find((p) => p.phase === "human" && p.name !== "")?.name).toBe("Publish now?");
  });
});

/** The guest's page turns into the shop's own page, as after a sign-in. */
function signIn() {
  setTimeout(() => { document.body.innerHTML = '<nav><a href="/account/dashboard/main">Dashboard</a></nav>'; }, 80);
  return {};
}
