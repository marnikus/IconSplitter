// @vitest-environment happy-dom
// The robot's hands on Creative Market's product editor, over the page the user pasted
// (2026-12-26): every field is one the page really has, and what counts is what the page
// remembers, not what its HTML shows.

import { afterEach, describe, expect, it, vi } from "vitest";
import { stepSource } from "../tools/bridge/creativeweb/page.mjs";
import * as steps from "../tools/bridge/creativeweb/steps.mjs";
import { addTags } from "../tools/bridge/creativeweb/tags.mjs";
import { FORM, PRICES } from "./fixtures/creativeweb/fakestate.mjs";
import { editorHtml, localCreative } from "./fixtures/creativeweb/localpage";

const pause = (ms = 12) => new Promise((resolve) => { setTimeout(resolve, ms); });
const kit = () => steps.pageKit();
afterEach(() => { document.body.innerHTML = ""; });

describe("the pasted page", () => {
  it("carries nothing of the shop it came from", () => {
    expect(editorHtml()).not.toMatch(/marnikus/i);
  });

  it("is read as it was: category, chosen properties, no price, no answer, nothing sent", () => {
    document.body.innerHTML = editorHtml();
    const r = steps.readPage(kit());
    expect(r).toMatchObject({ signedIn: true, editor: true, home: false, locked: false, dialog: null, problems: "", notice: "", can: { save: true, publish: true } });
    expect(r.form).toMatchObject({
      category: "Icons", subcategory: "Outline", title: "", words: 0, ai: null,
      prices: { Personal: "", Commercial: "", "Extended Commercial": "" }, properties: ["Layered", "Dimensions", "DPI", "Vector"],
    });
    expect(r.form.options[0]).toContain("Templates & Themes");
    expect(r.form.options[1]).toEqual(["Duotone", "Emojis", "Outline", "Solid"]);
    expect([r.sale, r.gallery]).toMatchObject([{ busy: false, wrong: "" }, { busy: false, wrong: "" }]);
  });

  it("counts the pictures a person can see: no empty box, no small drawing, none still on its way", () => {
    document.body.innerHTML = editorHtml();
    const zone = document.querySelector("#product-gallery-file-input-input")!.closest("section")!, gallery = () => steps.readPage(kit()).gallery;
    const wide = (width: number, top = 0) => ({ value: () => ({ width, height: 80, left: 0, right: width, top, bottom: top + 80 }) });
    const image = (src: string, complete: boolean, naturalWidth: number, width = 120) => {
      const img = document.createElement("img");
      if (src !== "") img.setAttribute("src", src);
      Object.defineProperties(img, { complete: { value: complete }, naturalWidth: { value: naturalWidth }, getBoundingClientRect: wide(width) });
      zone.append(img);
      return img;
    };
    zone.append(document.createElement("div"));
    image("", true, 0); image("/spinner.svg", true, 20); image("data:image/gif;base64,R0lGOD", true, 1); image("/broken.jpg", true, 0); image("/tool.png", true, 48, 24);
    expect(gallery()).toMatchObject({ pictures: 0, busy: false });
    image("/first.jpg", true, 1820);
    const second = image("/second.jpg", false, 0);
    expect(gallery()).toMatchObject({ pictures: 1, busy: true });
    second.remove();
    zone.insertAdjacentHTML("beforeend", `<div style="background-image: url('/third.jpg')"></div>`);
    const third = zone.lastElementChild!;
    Object.defineProperty(third, "getBoundingClientRect", { ...wide(120, 90), configurable: true });
    expect(gallery()).toMatchObject({ pictures: 2, busy: false });
    third.removeAttribute("style"); // the box is there, the picture not yet
    expect(gallery()).toMatchObject({ pictures: 1, busy: true });
  });

  it("does not take the place for files above one wide picture for an empty box, and reads the site's own count", () => {
    document.body.innerHTML = editorHtml();
    const zone = document.querySelector("#product-gallery-file-input-input")!.closest("section")!, img = document.createElement("img");
    const box = (top: number, height: number) => ({ value: () => ({ width: 670, height, left: 253, right: 923, top, bottom: top + height }) });
    img.setAttribute("src", "/first.jpg");
    Object.defineProperties(img, { complete: { value: true }, naturalWidth: { value: 1820 }, getBoundingClientRect: box(600, 440) });
    zone.append(img);
    Object.defineProperty(zone.querySelector(".product-gallery__file-input")!, "getBoundingClientRect", box(100, 240));
    expect(steps.readPage(kit()).gallery).toMatchObject({ pictures: 1, listed: 0, busy: false });
    zone.insertAdjacentHTML("beforeend", "<span>2 of 2</span>");
    expect(steps.readPage(kit()).gallery).toMatchObject({ pictures: 1, listed: 2 });
  });

  it("finds the one sentence when a whole part of the form wears the mark", () => {
    document.body.innerHTML = editorHtml();
    const zone = document.querySelector("#product-gallery-file-input-input")!.closest("section")!, problems = () => steps.readPage(kit()).problems;
    zone.classList.add("section--error");
    expect(problems()).toMatch(/at least 3 images perform best$/);
    zone.insertAdjacentHTML("beforeend", "<p>Please wait for all images to finish uploading.</p>");
    expect(problems()).toBe("Please wait for all images to finish uploading.");
  });

  it("does not take the large view of a picture for another picture", () => {
    document.body.innerHTML = editorHtml();
    const zone = document.querySelector("#product-gallery-file-input-input")!.closest("section")!;
    const counts = [542, 120, 120].map((width) => {
      const img = document.createElement("img");
      img.setAttribute("src", `/${width}.jpg`);
      Object.defineProperties(img, { complete: { value: true }, naturalWidth: { value: 1820 }, getBoundingClientRect: { value: () => ({ width, height: 80, left: width, right: 2 * width, top: 0, bottom: 80 }) } });
      zone.append(img);
      return steps.readPage(kit()).gallery!.pictures;
    });
    expect(counts).toEqual([1, 1, 2]);
  });

  it("ships every step into the page as one text", () => {
    for (const step of [...Object.values(steps).filter((s) => typeof s === "function" && s !== steps.pageKit), addTags]) {
      expect(() => new Function(`return ${stepSource(step as never, {})}`)).not.toThrow();
    }
  });
});

describe("one field at a time", () => {
  const start = async (flags = {}) => { const local = localCreative(flags); await local.page.open(); return local; };
  const drafts = async ({ page, site }: ReturnType<typeof localCreative>) => { await page.save(); await pause(); return site.drafts[0]; };

  it("chooses the category, then the subcategory, and refuses one the site does not have", async () => {
    const local = await start();
    expect((await local.page.read())!.form!.category).toBe("");
    expect([await local.page.pick(0, "Fonts & Co"), await local.page.pick(0, "icons")]).toEqual([false, true]);
    await pause();
    expect(await local.page.pick(1, "Outline")).toBe(true);
    await pause();
    expect(await drafts(local)).toMatchObject({ category: "Icons", subcategory: "Outline" });
  });

  it("writes title, search texts, prices and values so that the page hears them", async () => {
    const local = await start(), { page } = local;
    expect([await page.title("Food & <icons>"), await page.openSeo(), await page.seo({ title: "Food", description: "Fresh food" })]).toEqual([true, true, true]);
    expect(await page.prices({ ...PRICES, Enterprise: 99 })).toEqual(["Enterprise"]);
    expect(await page.properties([...FORM.properties, "Animated"])).toEqual(["Animated"]);
    await pause();
    expect(await page.values({ Dimensions: "5500x3000", DPI: "72", Weight: "1" })).toEqual(["Weight"]);
    expect(await page.ai(false)).toBe(true);
    expect((await page.read())!.form).toMatchObject({ title: "Food & <icons>", ai: false, prices: { Personal: "14", Commercial: "17", "Extended Commercial": "56" }, properties: ["Layered", "Dimensions", "DPI", "Vector"] });
    expect(await drafts(local)).toMatchObject({
      title: "Food & <icons>", seoTitle: "Food", seoText: "Fresh food", ai: false, values: { Dimensions: "5500x3000", DPI: "72" }, properties: ["Layered", "Dimensions", "DPI", "Vector"],
      prices: { Personal: "14", Commercial: "17", "Extended Commercial": "56" },
    });
  });

  it("reads what the page has against the title, not a mere counter", async () => {
    const { page } = await start();
    const note = async (title: string) => { await page.title(title); return (await page.read())!; };
    expect(await note("Accounting and bookkeeping line icon collection")).toMatchObject({ problems: expect.stringMatching(/too long/), form: { titleNote: "Product title is too long. (47 / 36 characters)" } });
    expect(await note("Accounting & Bookkeeping Icons")).toMatchObject({ problems: "", form: { titleNote: "" } });
    document.querySelector(".product-title__note")!.textContent = "30 / 36 characters";
    expect((await page.read())!).toMatchObject({ problems: "", form: { titleNote: "" } });
  });

  it("switches off a property that is not meant", async () => {
    const local = await start();
    await local.page.properties(["Tileable", "Vector"]); await pause();
    await local.page.properties(["Vector"]); await pause();
    expect((await drafts(local)).properties).toEqual(["Vector"]);
  });

  it("pastes the description in paragraphs, with its signs", async () => {
    const local = await start();
    await local.page.describe(["Pear & <lemon> icons", "Files: SVG"]);
    expect((await local.page.read())!.form!.words).toBe(6);
    expect((await drafts(local)).text).toBe("Pear & <lemon> icons\nFiles: SVG");
  });

  it("presses an occasion only when a keyword says exactly that", async () => {
    const local = await start();
    expect(await local.page.occasions(["wedding", "birthdays", "gold"])).toEqual(["Wedding"]);
    expect((await drafts(local)).chips).toEqual(["Wedding"]);
  });
});

describe("tags", () => {
  const tagsOf = async (flags: object, tags: string[], ms = 120) => {
    const local = localCreative(flags);
    await local.page.open();
    return { ...local, got: (await local.page.tags({ tags, ms }))! };
  };

  it("adds what the site knows, takes one for many, and names the rest", async () => {
    const { got, page, site } = await tagsOf({}, ["icon", "Banana", "harvest", "web design", "icons"]);
    expect(got).toMatchObject({ added: ["icon", "Banana", "web design", "icons"], unknown: ["harvest"], left: [], field: true });
    await page.save(); await pause();
    expect(site.drafts[0].tags).toEqual(["icons", "banana", "web design"]);
  });

  it("presses what the open list shows without a search", async () => {
    const { got, site } = await tagsOf({ listsAll: true }, ["vector", "outline"]);
    expect(got.added).toEqual(["vector", "outline"]);
    expect(site.notes).toEqual(["search"]); // only the field emptied at the end
  });

  it("stops at the site's limit and says what is left", async () => {
    const { got } = await tagsOf({ maxTags: 2 }, ["icon", "vector", "food", "apple"], 60);
    expect(got).toMatchObject({ added: ["icon", "vector"], left: ["food", "apple"] });
  });

  it("waits less for an unknown tag once it knows how fast the site answers", async () => {
    const { page, got } = await tagsOf({}, ["vector"], 800);
    const began = Date.now();
    await page.tags({ tags: ["nothing", "like", "this"], ms: 800, slowest: got.slowest });
    expect(Date.now() - began).toBeLessThan(1500);
  });

  it("waits its full time all the same when the window is covered: Chrome lets such a page's clocks tick once a second", async () => {
    const { page, got } = await tagsOf({}, ["vector"], 400), covered = vi.spyOn(document, "hidden", "get").mockReturnValue(true), began = Date.now();
    const { unknown } = (await page.tags({ tags: ["nothing"], ms: 400, slowest: got.slowest, open: false }))!;
    covered.mockRestore();
    expect([unknown, Date.now() - began >= 400]).toEqual([["nothing"], true]);
  });
});
