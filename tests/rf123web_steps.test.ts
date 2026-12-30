// @vitest-environment happy-dom
// The robot's reading of 123RF's own markup: the pages the user pasted on 2026-12-26, one
// for each step of the way. If 123RF changes its handles, these pages are replaced by new
// ones and the tests say what the robot no longer finds.

import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { pageOf, RF123_ORIGIN, stepSource } from "../tools/bridge/rf123web/page.mjs";
import * as steps from "../tools/bridge/rf123web/steps.mjs";

const show = (...names: string[]) => { document.body.innerHTML = names.map((name) => readFileSync(`tests/fixtures/rf123web/${name}.html`, "utf8")).join("\n"); };
const kit = () => steps.pageKit();
const read = () => steps.readPage(kit());
/** What was pressed, by the id of the button. */
function pressed(): string[] {
  const seen: string[] = [];
  document.body.addEventListener("click", (e) => { seen.push((e.target as HTMLElement).id); });
  return seen;
}

afterEach(() => { document.body.replaceWith(document.createElement("body")); });

describe("123RF's own pages", () => {
  it("reads tab Draft: its numbers, its files, and that somebody is signed in", () => {
    show("manage");
    expect(read()).toMatchObject({
      signedIn: true, screen: "manage", onTab: true, counts: { draft: 1, pending: 0 }, page: { n: 1, of: 1 }, dialog: null, queue: null,
      cards: [{ id: "author261200019", picked: false, complete: true }], submit: null,
    });
  });

  it("goes the user's way: Upload content, Vectors, Commercial, Proceed, Upload via FTP", () => {
    show("manage");
    let seen = pressed();
    expect(steps.pressUpload(kit())).toBe(true);
    expect(seen).toEqual(["upload-content-button"]);
    show("manage", "choose");
    expect(read()).toMatchObject({ screen: "choose", dialog: null });
    seen = pressed();
    expect(steps.pressVectors(kit())).toBe(true);
    expect(seen).toEqual(["upload-vectors-card"]);
    show("manage", "license");
    expect(read()).toMatchObject({ screen: "license", commercial: true, dialog: null });
    seen = pressed();
    expect(steps.pressLicense(kit())).toBe(true);
    expect(seen).toEqual(["upload-new-release-button"]);
    show("upload");
    expect(read()).toMatchObject({ screen: "upload", queue: null });
    seen = pressed();
    expect(steps.pressFtp(kit())).toBe(true);
    expect(seen).toEqual(["goto-ftp-upload"]);
  });

  it("goes on only with the licence Commercial", () => {
    show("license");
    document.querySelector<HTMLInputElement>("#licensetype-rb-commercial")!.checked = false;
    document.querySelector<HTMLInputElement>("#licensetype-rb-editorial")!.checked = true;
    const seen = pressed();
    expect(read().commercial).toBe(false);
    expect(steps.pressLicense(kit())).toBe(false);
    expect(steps.pickCommercial(kit())).toBe(true);
    expect(seen).toEqual(["licensetype-rb-commercial"]);
  });

  it("reads the queue: Completed, 14 files by name, and presses Proceed once", () => {
    show("queue");
    const { screen, queue } = read();
    expect(screen).toBe("queue");
    expect(queue).toMatchObject({ status: "Completed", done: true, total: 14, refused: [] });
    expect(queue.names).toHaveLength(14);
    expect(queue.names[5]).toBe("0002-Family_faces_line_icon_collection_Parents_children_and_the_baby");
    const seen = pressed();
    expect(steps.pressRefresh(kit())).toBe(true);
    expect(steps.pressProceed(kit())).toBe(true);
    expect(seen).toEqual(["textlink-refresh-ftp", "goto-manage-content"]);
  });

  it("reads the queue in Czech as the user pasted it: Dokončeno, 14 files, Pokračovat", () => {
    show("queue_cs");
    const { screen, signedIn, queue } = read();
    expect([screen, signedIn]).toEqual(["queue", true]);
    expect(queue).toMatchObject({ status: "Dokončeno", done: true, working: false, total: 14, refused: [] });
    expect([queue.names.length, queue.names[4]]).toEqual([14, "0001-two-pizza-slices_04_v1"]);
    const seen = pressed();
    expect(steps.pressProceed(kit())).toBe(true);
    expect(seen).toEqual(["goto-manage-content"]);
  });

  it("reads what 123RF says about files in its list “Upload unsuccessful”, and presses no Proceed there (picture of 2026-12-30)", () => {
    show("queue_failed");
    const { queue } = read(), why = "Vector is in process queue now.";
    expect(queue).toMatchObject({ done: true, names: [], total: 0 });
    expect(queue.refused).toEqual([
      { name: "0001-Friends_for_dinner_line_icon_collection_An_open_door_and_a_long_table", why }, { name: "0008-Click_here_line_icon_collection_One_tap_that_makes_things_happen", why },
    ]);
    expect(steps.pressProceed(kit())).toBe(false);
  });

  it("reads its words without the page styles that stand inside the link (live, 2026-12-30: “… queue now. .ButtonTextLink--wrapper { &:hover …”)", () => {
    show("queue_failed");
    for (const link of document.querySelectorAll('[id="file-name"] ~ td a')) link.insertAdjacentHTML("beforeend", "<style>.ButtonTextLink--wrapper { &:hover { color: #595959 !important; } }</style>");
    expect(read().queue.refused.map((file: { why: string }) => file.why)).toEqual(["Vector is in process queue now.", "Vector is in process queue now."]);
    expect(document.querySelectorAll("#upload-progress-wrapper style")).toHaveLength(2);
  });

  it.each([["100 %", true, false], ["Nahrávání 40 %", false, true], ["%40 yüklendi", false, true], ["Zakończono", false, false], ["Incomplete", false, false], ["Nedokončeno", false, false], ["Completed 99%", false, true]])(
    "reads the state “%s” in any language: done %s, still working %s", (status, done, working) => {
      show("queue_cs");
      document.querySelector("#uploading-percentage-status")!.textContent = status;
      expect(read().queue).toMatchObject({ status, done, working });
    });

  it.each([["Celkem: 1 234 souborů", 1234], ["Celkem: 1\u00a0234 souborů", 1234], ["Total: 1,234 files", 1234], ["Total: 1.234", 1234], ["14 z 100", 14]])("reads the number in “%s”", (text, n) => {
    show("queue_cs");
    document.querySelector("#total-uploaded-file")!.textContent = text;
    expect(read().queue.total).toBe(n);
  });

  it("knows 123RF's own language addresses as its site, and no other", () => {
    const onSite = async (origin: string) => (await pageOf(async () => ({ origin }), async () => undefined, RF123_ORIGIN).read() as { onSite: boolean }).onSite;
    return expect(Promise.all(["https://www.123rf.com", "https://cz.123rf.com", "https://accounts.google.com", "https://cz.123rf.com.evil.example"].map(onSite))).resolves.toEqual([true, true, false, false]);
  });

  it("does not take a queue that still works for a finished one, and never proceeds with an empty list", () => {
    show("queue");
    document.querySelector("#uploading-percentage-status")!.textContent = "Uploading 40%";
    expect(read().queue.done).toBe(false);
    for (const row of document.querySelectorAll("#file-name")) row.closest("tr")!.remove();
    expect(read().queue.names).toEqual([]);
    expect(steps.pressProceed(kit())).toBe(false);
  });

  it("presses Submit only when exactly the meant files are ticked, and the button says their number", () => {
    show("selected");
    for (const box of document.querySelectorAll<HTMLInputElement>("#manage-content-gallery input")) box.checked = true;
    const { cards, submit } = read(), ids = cards.map((c: { id: string }) => c.id);
    expect(ids).toHaveLength(15);
    expect(submit).toEqual({ count: 15, can: true });
    const seen = pressed();
    expect(steps.pressSubmit(kit(), ids.slice(1))).toBe(false);
    expect(steps.pressSubmit(kit(), ids)).toBe(true);
    expect(seen).toEqual(["save-img-details-btn"]);
  });

  it("ticks all files of the page with 123RF's own box, and one file with its own", () => {
    show("manage");
    const seen = pressed();
    expect(steps.pressSelectAll(kit())).toBe(true);
    expect(steps.toggleCard(kit(), "author261200019")).toBe(true);
    expect(steps.toggleCard(kit(), "delete-button")).toBe(false);
    expect(seen).toEqual(["selectAll", "author261200019"]);
  });

  it("has no step for Delete, AI auto-fill or Upload CSV", () => {
    const code = readFileSync("tools/bridge/rf123web/steps.mjs", "utf8");
    expect(code).not.toMatch(/#delete-button|ai-keyworder|upload-csv|save-draft/);
  });

  it("sees a pop-up it does not know, but neither its own two nor a cookie banner as one", () => {
    show("manage");
    document.body.insertAdjacentHTML("beforeend", '<div id="cookie-consent" role="alertdialog">We use cookies</div><div class="modal fade show" role="dialog"><div id="license-type-modal">Select license type</div></div>');
    expect(read().dialog).toBeNull();
    document.body.insertAdjacentHTML("beforeend", '<div class="modal fade show" role="dialog"><h4>Submit 15 photos?</h4><p>They go to review.</p><button data-testid="yes">Submit</button><button>Cancel</button></div>');
    expect(read().dialog).toEqual({ text: "Submit 15 photos? They go to review.", buttons: [{ text: "Submit", handle: "yes" }, { text: "Cancel", handle: "" }] });
  });

  it("knows 123RF's tutorial as the user pasted it: no question, and Skip is pressed in any language", () => {
    show("manage", "tour");
    expect(read()).toMatchObject({ dialog: null, tour: true });
    const button = document.querySelector<HTMLElement>('[data-action="skip"]')!, seen: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(".__floater button")) { el.textContent = "Přeskočit"; el.addEventListener("click", () => { seen.push(el.dataset.action!); }); }
    expect(steps.skipTour(kit())).toBe(true);
    expect(seen).toEqual(["skip"]);
    button.remove(); // its last page may have none: it is left alone
    expect([read().dialog, read().tour, steps.skipTour(kit())]).toEqual([null, false, false]);
  });

  it("still asks the person at a pop-up that is no tutorial", () => {
    show("manage");
    document.body.insertAdjacentHTML("beforeend", '<div role="alertdialog" aria-modal="true"><span>Step 1/2</span><p>Do you own these files?</p><button>Next</button></div>');
    expect(read()).toMatchObject({ dialog: { text: "Step 1/2 Do you own these files?" }, tour: false });
  });

  it("knows 123RF's home page with nobody signed in, a sign-in form, and a home page after the sign-in", () => {
    const at = (html: string) => { document.body.innerHTML = html; const { signedIn, home, screen } = read(); return [signedIn, home, screen]; };
    expect(at('<main>Stock photos</main><button id="sidebar-button-login">Log in</button>')).toEqual([false, false, ""]);
    expect(at('<form><input type="password"></form>')).toEqual([false, false, ""]);
    expect(at("<main>Stock photos</main>")).toEqual([false, true, ""]);
    expect(at("")).toEqual([false, false, ""]);
  });

  it("ships every step as text that runs on its own", () => {
    const run = (text: string) => new Function(`return ${text}`)(); // what the browser does with it
    show("queue");
    expect(run(stepSource(steps.readPage)).queue.total).toBe(14);
    expect(run(stepSource(steps.pressSubmit, ["1"]))).toBe(false);
  });
});
