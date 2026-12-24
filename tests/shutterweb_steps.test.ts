// @vitest-environment happy-dom
// The robot's reading of Shutterstock's own markup: the page the user pasted on
// 2026-12-23 with two files ticked. If Shutterstock changes its handles, this page is
// replaced by a new one and these tests say what the robot no longer finds.

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as steps from "../tools/bridge/shutterweb/steps.mjs";
import { stepSource } from "../tools/bridge/shutterweb/page.mjs";

const HTML = readFileSync("tests/fixtures/shutterweb/not-submitted.html", "utf8");
const kit = () => steps.pageKit();
const read = () => steps.readPage(kit());

beforeEach(() => { document.body.innerHTML = HTML; });
afterEach(() => { document.body.innerHTML = ""; });

describe("Shutterstock's own page", () => {
  it("reads the tab, its files and what they still miss", () => {
    expect(read()).toMatchObject({
      signedIn: true, onTab: true, lang: "en", images: 2, page: { n: 1, of: 1 }, dialog: null, notice: "",
      cards: [
        { id: "4000000101", name: "Team_turning_a_gear_wheel_together.eps", picked: true, attention: true },
        { id: "4000000102", name: "Three_people_talking_in_a_group.eps", picked: true, attention: true },
      ],
    });
  });

  it("reads the form: with two files ticked it is of no single one, and Submit names their number", () => {
    expect(read().form).toEqual({
      title: "Multipleitemsselected", description: "", category: "", imageType: "illustration", commercial: true,
      keywords: ["accuracy", "black", "businessman", "division", "interface"], typed: "", canSubmit: true, count: 2, errors: "",
    });
  });

  it("finds every control it has to press", () => {
    const k = kit();
    let opened = "";
    for (const field of ["category1", "category2", "imageType"]) document.querySelector(`[data-testid="${field}"] [role="button"]`)!.addEventListener("mousedown", () => { opened = field; });
    expect(steps.openChoices(k, "category1")).toBe(true);
    expect(opened).toBe("category1");
    expect(steps.openChoices(k, "imageType")).toBe(true);
    expect(opened).toBe("imageType");
    expect(k.words()).not.toBeNull();
    expect(k.usable(k.byT("edit-dialog-save-button"))).toBe(true);
    expect(k.cards().map(k.boxOf).every(k.usable)).toBe(true);
    expect(steps.pressNextPage(k)).toBe(false); // there is one page only
  });

  it("selects the page with the page's own button, and never presses the one that deselects it, nor Delete", () => {
    const pressed: string[] = [];
    for (const el of document.querySelectorAll("#bulk-editor button")) el.addEventListener("click", () => { pressed.push(el.textContent!.trim()); });
    expect(read().selectPage).toBe(false); // both files are ticked: it says "Deselect page"
    expect(steps.pressSelectPage(kit())).toBe(false);
    [...document.querySelectorAll("#bulk-editor p")].find((p) => p.textContent === "Deselect page")!.textContent = "Select page";
    expect(read().selectPage).toBe(true);
    expect(steps.pressSelectPage(kit())).toBe(true);
    expect(pressed).toEqual(["Select page"]);
  });

  it("writes into the form only while it shows exactly the file that is meant", () => {
    const k = kit();
    expect(steps.setDescription(k, { name: "Three_people_talking_in_a_group.eps", text: "x" })).toBe(false);
    expect(steps.typeKeywords(k, { name: "Three_people_talking_in_a_group.eps", text: "x" })).toBe(false);
    document.querySelector('[data-testid="editInfo"] h3')!.textContent = "Three_people_talking_ in_a_group.eps";
    expect(steps.setDescription(k, { name: "Three_people_talking_in_a_group.eps", text: "Three people talk" })).toBe(true);
    expect(document.querySelector<HTMLTextAreaElement>('textarea[name="description"]')!.value).toBe("Three people talk");
  });

  it("presses Submit only when exactly the meant files are ticked", () => {
    let pressed = 0;
    document.querySelector('[data-testid="edit-dialog-submit-button"]')!.addEventListener("click", () => { pressed += 1; });
    expect(steps.pressSubmit(kit(), ["4000000101"])).toBe(false);
    expect(steps.pressSubmit(kit(), ["4000000101", "4000000109"])).toBe(false);
    expect(pressed).toBe(0);
    expect(steps.pressSubmit(kit(), ["4000000102", "4000000101"])).toBe(true);
    expect(pressed).toBe(1);
  });

  it("sees a pop-up it does not know, but neither the form nor a cookie banner as one", () => {
    document.body.insertAdjacentHTML("beforeend", '<div id="onetrust-banner-sdk" role="dialog">We use cookies</div><div class="MuiDialog-root"><div role="dialog"><form data-testid="editDialogForm"></form></div></div>');
    expect(read().dialog).toBeNull();
    document.body.insertAdjacentHTML("beforeend", '<div class="MuiDialog-root"><div role="dialog"><h2>Submit 2 items?</h2><p>They go to review.</p><button data-testid="yes">Submit</button><button>Cancel</button></div></div>');
    expect(read().dialog).toEqual({ text: "Submit 2 items? They go to review.", buttons: [{ text: "Submit", handle: "yes" }, { text: "Cancel", handle: "" }] });
  });

  it("ships every step as text that runs on its own", () => {
    const run = (text: string) => new Function(`return ${text}`)(); // what the browser does with it
    expect(run(stepSource(steps.readPage)).images).toBe(2);
    expect(run(stepSource(steps.pressSubmit, ["1"]))).toBe(false);
  });
});
