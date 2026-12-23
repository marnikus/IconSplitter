// @vitest-environment happy-dom
// The robot's in-page steps against Adobe's OWN markup of tab "New" (pasted by
// the user, 2026-12-22) and against the stand-in's pop-ups: every handle the run
// needs is found, and the dangerous presses refuse when they are not sure.

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as dialog from "../tools/bridge/adobeweb/dialogsteps.mjs";
import * as steps from "../tools/bridge/adobeweb/steps.mjs";
import { tabUrl, stepSource } from "../tools/bridge/adobeweb/page.mjs";

const PASTED = readFileSync("tests/fixtures/adobeweb/new-tab.html", "utf8");
const kit = () => steps.pageKit();
const byT = (name: string) => document.querySelector<HTMLElement>(`[data-t="${name}"]`)!;

afterEach(() => { document.body.innerHTML = ""; });

describe("Adobe's own page, tab New with one ready file", () => {
  beforeEach(() => {
    document.body.innerHTML = PASTED;
    byT("content-spinner-wrapper").style.display = "none";
    // Copied markup keeps the label's look but not the live "checked" of a box: put it back.
    for (const box of document.querySelectorAll<HTMLInputElement>('label[class*="is-checked"] input')) box.checked = true;
  });

  it("reads the file, its dot, the Submit button and the side panel", () => {
    const r = steps.readPage(kit());
    expect(r).toMatchObject({ signedIn: true, signIn: false, loading: false, saving: false, canSave: false });
    expect(r.tiles).toEqual([{ id: "7000000001", selected: true, state: "ready", saveFailed: false }]);
    expect(r.submit).toEqual({ can: true, count: 1 });
    expect(r.panel).toMatchObject({ ids: ["7000000001"], name: "0001-apple-and-carrot_01_v1.eps", keywords: 39, ai: "no", leftOut: false });
    expect(r.panel!.title).toMatch(/^A simple line icon featuring healthy fresh produce/);
  });

  it("sees the covering spinner as loading", () => {
    byT("content-spinner-wrapper").style.display = "block";
    expect(steps.readPage(kit()).loading).toBe(true);
  });

  it("finds Select All by its place, and leaves it alone while everything is selected", () => {
    const box = [...document.querySelectorAll<HTMLInputElement>('[data-t="assets-content-grid-wrapper"] input[type=checkbox]')][0];
    let pressed = 0;
    box.addEventListener("click", () => { pressed += 1; });
    expect(steps.selectAll(kit())).toBe("done");
    expect(pressed).toBe(0);
    kit().tileEls()[0].setAttribute("aria-selected", "false");
    box.checked = false;
    expect(steps.selectAll(kit())).toBe("pressed");
    expect(pressed).toBe(1);
  });

  it("sets Graphic Resources, No and the AI box through the page's own events", () => {
    const seen: string[] = [];
    const select = document.querySelector<HTMLSelectElement>('select[name="category"]')!;
    select.addEventListener("change", () => seen.push(`category ${select.value} ${select.selectedOptions[0].textContent}`));
    byT("has-release-no").addEventListener("change", () => seen.push("no"));
    document.querySelector("#content-tagger-generative-ai-checkbox")!.addEventListener("change", () => seen.push("ai"));
    expect(steps.setCategory(kit(), "10432")).toBe(true);
    expect(steps.setNoPeople(kit())).toBe(true);
    expect(steps.toggleAi(kit())).toBe(true);
    expect(seen).toEqual(["category 10432 Graphic Resources", "no", "ai"]);
    expect(steps.setCategory(kit(), "99")).toBe(false);
    expect(steps.readPage(kit()).panel).toMatchObject({ category: "10432", noPeople: true, ai: "yes" });
  });

  it("writes a title only while exactly that file is open", () => {
    const typed: string[] = [];
    byT("asset-title-content-tagger").addEventListener("input", (e) => typed.push((e.target as HTMLTextAreaElement).value));
    expect(steps.setTitle(kit(), { id: "7000000002", title: "wrong file" })).toBe(false);
    expect(steps.setTitle(kit(), { id: "7000000001", title: "Apple" })).toBe(true);
    const tile = kit().tileEls()[0].closest(".container-inline-block")!;
    tile.parentElement!.append(tile.cloneNode(true)); // a second file is selected as well
    expect(steps.setTitle(kit(), { id: "7000000001", title: "both" })).toBe(false);
    expect(typed).toEqual(["Apple"]);
  });

  it("presses Submit, and Save work only when it is on", () => {
    let submitted = 0;
    byT("submit-moderation-button").addEventListener("click", () => { submitted += 1; });
    expect(steps.pressSubmit(kit())).toBe(true);
    expect(submitted).toBe(1);
    expect(steps.pressSave(kit())).toBe(false);
  });

  it("ships as page code that needs nothing from outside", () => {
    const value = new Function(`return ${stepSource(steps.readPage)}`)() as { submit: { count: number } };
    expect(value.submit.count).toBe(1);
    expect(new Function(`return ${stepSource(dialog.readDialog)}`)()).toEqual({ step: "none" });
  });
});

const modal = (body: string) => { document.body.innerHTML = `<div class="mti-modal modal--submission" role="dialog"><div class="modal__body">${body}</div></div>`; };
const thumb = (id: number, checked: boolean, face = false) => `<input type="checkbox" data-t="content-moderation-review-thumbnail-checkbox"${checked ? " checked" : ""}><img class="submission-thumbnail${face ? " missing-release" : ""}" src="https://t.invalid/110_F_${id}_x.jpg">`;

describe("the Submit pop-ups", () => {
  it("tells the terms, the loading and the closed state apart", () => {
    expect(dialog.readDialog(kit())).toEqual({ step: "none" });
    modal('<div class="spinner"></div>');
    expect(dialog.readDialog(kit())).toEqual({ step: "loading" });
    modal('<input type="checkbox" id="tc-reviewed-guidelines" checked><input type="checkbox" id="tc-understand-guidelines"><button data-t="continue-moderation-button" disabled></button>');
    expect(dialog.readDialog(kit())).toEqual({ step: "terms", open: 1, boxes: 2, can: false });
    expect(dialog.pressContinue(kit())).toBe(false);
    expect(dialog.tickTerm(kit())).toBe(true);
    expect(dialog.tickTerm(kit())).toBe(false);
  });

  it("never presses Verify of the human check, which has the handle of the last Submit", () => {
    modal('<a data-t="captcha-close-button"></a><button data-t="send-moderation-button">Verify</button>');
    let pressed = 0;
    byT("send-moderation-button").addEventListener("click", () => { pressed += 1; });
    expect(dialog.readDialog(kit())).toEqual({ step: "human" });
    expect(dialog.pressFinal(kit(), 1)).toBe(false);
    expect(pressed).toBe(0);
  });

  it("presses the last Submit only with exactly the expected files ticked", () => {
    modal(`<label><input type="checkbox"> Select all</label>${thumb(7000000001, true)}${thumb(7000000002, false)}<button data-t="send-moderation-button">Submit</button>`);
    let pressed = 0;
    byT("send-moderation-button").addEventListener("click", () => { pressed += 1; });
    expect(dialog.readDialog(kit())).toMatchObject({ step: "review", total: 2, on: 1, faces: 0, aiWarning: false });
    expect(dialog.pressFinal(kit(), 2)).toBe(false);
    expect(dialog.tickAllFinal(kit())).toBe(true);
    expect(pressed).toBe(0);
    expect(dialog.pressFinal(kit(), 1)).toBe(true);
    expect(pressed).toBe(1);
  });

  it("names the files that miss a model release", () => {
    modal(`${thumb(7000000001, true, true)}${thumb(7000000002, true)}<div data-t="image-moderation-missing-release-label"></div>`);
    expect(dialog.readDialog(kit())).toMatchObject({ faceWarning: true, faces: 1, faceIds: ["7000000001"] });
  });
});

describe("tabUrl", () => {
  it("keeps the page's language and asks for 100 files a page", () => {
    expect(tabUrl("https://a.b", "/uk/uploads", "uploads", 1)).toBe("https://a.b/uk/uploads");
    expect(tabUrl("https://a.b", "/uploads", "uploads", 3)).toBe("https://a.b/uploads?limit=100&page=3");
    expect(tabUrl("https://a.b", "", "uploads", 1)).toBe("https://a.b/uploads");
  });
});
