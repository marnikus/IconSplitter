// @vitest-environment happy-dom
// svg_builder_saves_itself.test.tsx — whatever is changed on a finished sheet, its files in the database follow without a click
// (2027-01-01, docs/current/sor/library-saves-itself.md; user: "some changes require the approve to DB resaving. do not ask
// user do this. if any changes on artboards made resave it automatically in DB. Including changing in any parts of work, also
// in metadata or text in banner"). The app and the real database code: helpers/sheetapp.tsx.
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_FORMAT_OPTIONS } from "../src/lib/exportformats";
import type { FinalArtboard } from "../src/lib/svgBuilder/artboards";
import { acceptSheetMetadata } from "../src/lib/svgBuilder/metadata";
import type { SheetTemplate } from "../src/lib/svgBuilder/templates";
import { MANDATORY_TAGS } from "../src/lib/upload/meta";
import { buildUploadName } from "../src/lib/upload/uploadname";
import { editTiming } from "../src/library/filefollow";
import { sheetsTake } from "../src/svgBuilder/sheettakes";
import { saveBuilderFormats } from "../src/svgBuilder/formatstore";
import { setUploadName } from "../src/upload/uploadnamestore";
import { board, boardsNow, db, packages, press, q, reopen, rowOf, sentFiles, sheetApp, text, until } from "./helpers/sheetapp";
import { settle, waitUntil } from "./helpers/quiet";

vi.mock("../src/batch/store", async (importOriginal) => ({ ...await importOriginal<typeof import("../src/batch/store")>(), saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) }));

const words = (what: string) => ({ title: `Set of assorted ${what} icons`, description: `Providing clear ${what} symbols for pages with fog cloud sun rain snow wind`, tags: [...MANDATORY_TAGS, "fog", "cloud", "rain"] });
const FIRST = words("weather"), SECOND = words("forecast");
type Config = { banner: { title: string }; icons: { box: number } };
type Package = { id: string; stem: string; record: { metadata: { title: string } | null }; sheet?: { config: Config; icons: Array<{ id: string } | null> } };
const packageOf = async (id: string) => ((await db.post("/library/packages/list")).packages as Package[]).find((p) => p.id === id)!;
const recordOf = async (id: string) => ((await db.post("/library/packages/records", { ids: [id] })).records as Record<string, { icons: Record<string, string>; sheetState: string }>)[id];
const note = (id: string) => text(`builder-db-${id}`);
const inDb = (id: string) => waitUntil(() => note(id) === "✓ In DB", `${id} is saved`, 8000);
const type = async (id: string, value: string) => { const el = q(id) as HTMLInputElement; await act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value); el.dispatchEvent(new Event("input", { bubbles: true })); }); };
/** A sheet written into the database beside the app, by another program. */
const outside = async (id: string, icons: string[], over: Partial<FinalArtboard>) => { await db.post("/library/artboards/put", { items: [rowOf({ ...board(id, icons), ...over })] }); };
const lists = async () => { await waitUntil(() => q("builder-template-check-tpl-pair") !== null, "the templates"); if (q("builder-artboard-both") === null) { await press("builder-template-check-tpl-pair"); await press("builder-template-check-tpl-one"); } await waitUntil(() => q("builder-artboard-both") !== null, "the sheets are listed"); };
const open = async () => { if (!(q("builder-auto-save") as HTMLInputElement).checked) await press("builder-auto-save"); await press("builder-artboard-both"); await waitUntil(() => q("builder-artboard-both")?.classList.contains("is-open") === true, "it is on the stage"); };

describe("a finished sheet saves itself", () => {
  sheetApp();
  beforeEach(() => { editTiming.quietMs = 60; });

  it("its look is changed on the stage: saved once, without a click; the others are left alone", async () => {
    const before = (await recordOf("both")).sheetState;
    await open();
    await press("builder-linecap-square");
    await until(async () => (await recordOf("both")).sheetState !== before, "the files are of the new look");
    await inDb("both");
    await settle(700);
    expect(sentFiles()).toEqual(["both"]); // and nothing goes round in a circle
    expect(text("builder-toast")).not.toMatch(/Saved .* to the database/); // nobody asked for it
  }, 30_000);

  it("while the user goes on changing it nothing is made; then the last state is", async () => {
    editTiming.quietMs = 900;
    await open();
    for (const end of ["square", "round", "square"]) { await press(`builder-linecap-${end}`); await settle(650); } // each one is saved as the artboard after 600 ms
    expect(sentFiles()).toEqual([]);
    expect(note("both")).toBe("↻ Saving by itself");
    expect(q("builder-db-both")!.tagName).toBe("SMALL"); // nothing to click
    await inDb("both");
    expect(sentFiles()).toEqual(["both"]);
  }, 30_000);

  it("its template is changed: every finished sheet of it, never one that was not finished", async () => {
    const [{ json }] = ((await db.post("/library/templates/list")).templates as Array<{ id: string; json: SheetTemplate }>).filter((t) => t.id === "tpl-one");
    await db.post("/library/templates/put", { items: [{ id: json.id, name: json.name, folder: null, json: { ...json, config: { ...json.config, icons: { ...json.config.icons, box: 77 } } } }] });
    await reopen("tab-svg-builder"); await lists();
    await until(async () => sentFiles().length > 0, "the sheet of the template");
    await inDb("lone");
    await settle(500);
    expect([sentFiles(), await packages(), note("other")]).toEqual([["lone"], ["both", "lone"], "Not in DB · save"]);
  }, 30_000);

  it("its words and its text were changed outside the app: the files take both, and the name of the new text", async () => {
    const metadata = acceptSheetMetadata(FIRST), named = { metadata, uploadName: buildUploadName(FIRST) };
    await outside("both", ["apple", "bread"], named);
    await reopen("tab-svg-builder");
    await until(async () => (await packageOf("both")).stem === buildUploadName(FIRST), "the first text");
    await outside("both", ["apple", "bread"], { ...named, title: "NEIGHBORHOOD AND HOME ICONS", metadata: acceptSheetMetadata(SECOND) });
    await reopen("tab-svg-builder"); await lists();
    await until(async () => { const p = await packageOf("both"); return p.stem === buildUploadName(SECOND) && p.record.metadata?.title === SECOND.title; }, "the second text and its name");
    await inDb("both");
    expect((await boardsNow()).both).toMatchObject({ uploadName: buildUploadName(SECOND), title: "NEIGHBORHOOD AND HOME ICONS" });
  }, 40_000);

  it("another icon is on it, or another file name: saved as well; a name the user typed stays with the next text", async () => {
    await outside("both", ["apple", "cake"], { uploadName: "My_own_name" });
    await reopen("tab-svg-builder"); await lists();
    await until(async () => Object.keys((await recordOf("both")).icons).sort().join(" ") === "apple cake" && (await packageOf("both")).stem === "My_own_name", "the icon and the name");
    await outside("both", ["apple", "cake"], { uploadName: "My_own_name", metadata: acceptSheetMetadata(FIRST) });
    await reopen("tab-svg-builder"); await lists();
    await until(async () => (await packageOf("both")).record.metadata?.title === FIRST.title, "the text");
    expect((await packageOf("both")).stem).toBe("My_own_name");
  }, 40_000);

  it("stopped by the user: the row has its button, the line says how many wait; Go on saves them", async () => {
    await act(async () => { (await import("../src/library/filefollow")).stopFollowing(); });
    await open();
    await press("builder-linecap-square");
    await waitUntil(() => note("both") === "↻ Changed · save to DB", "the button", 8000);
    await waitUntil(() => /1 changed sheet .*stopped/.test(text("builder-files-follow")), "the line", 8000);
    expect(sentFiles()).toEqual([]);
    await press("builder-files-follow-go");
    await inDb("both");
    expect(sentFiles()).toEqual(["both"]);
  }, 30_000);

  it("files that cannot be made: tried once, then the row has the reason and its button; another change is a new try", async () => {
    saveBuilderFormats({ ...DEFAULT_FORMAT_OPTIONS, expandText: false, epsConverter: "inkscape" });
    await open();
    await press("builder-linecap-square");
    await waitUntil(() => /^Not saved — EPS:/.test(note("both")), "the reason", 8000);
    expect([q("builder-db-both")!.tagName, sentFiles()]).toEqual(["BUTTON", []]);
    saveBuilderFormats({ ...DEFAULT_FORMAT_OPTIONS, expandText: false });
    await press("builder-linecap-round");
    await inDb("both");
  }, 30_000);

  it("a text or a name given on the Upload tab goes into the sheet: it is not saved over by the sheet's older one", async () => {
    await outside("both", ["apple", "bread"], { metadata: acceptSheetMetadata(FIRST), uploadName: "Old_name" });
    for (const builderOpen of [true, false]) {
      const t = builderOpen ? FIRST : SECOND, name = builderOpen ? "Name_one" : "Name_two";
      await reopen(builderOpen ? "tab-svg-builder" : "tab-stock-upload");
      if (builderOpen) { await lists(); await inDb("both"); }
      await act(async () => { setUploadName("both", name); await sheetsTake(new Map([["both", { metadata: t, uploadName: name }], ["apple", { uploadName: "An_icon" }]])); });
      await until(async () => { const a = (await boardsNow()).both; return a.metadata?.title === t.title && a.uploadName === name; }, "the sheet has them");
    }
    await reopen("tab-svg-builder"); await lists();
    await until(async () => { const p = await packageOf("both"); return p.stem === "Name_two" && p.record.metadata?.title === SECOND.title; }, "its files too");
  }, 40_000);

  it("a title that is being typed is a draft: the files keep their text and name until ✓ Accept, and the row asks for nothing", async () => {
    await outside("both", ["apple", "bread"], { metadata: acceptSheetMetadata(FIRST), uploadName: buildUploadName(FIRST) });
    await reopen("tab-svg-builder"); await lists(); await inDb("both");
    db.calls.length = 0;
    await press("builder-artboard-both");
    await waitUntil(() => (q("upload-meta-title-both") as HTMLInputElement | null)?.value === FIRST.title, "its text");
    await type("upload-meta-title-both", SECOND.title);
    await settle(900); await inDb("both");
    expect(await packageOf("both")).toMatchObject({ stem: buildUploadName(FIRST), record: { metadata: { title: FIRST.title, state: "accepted" } } });
    await press("upload-meta-accept-both");
    await until(async () => { const p = await packageOf("both"); return p.stem === buildUploadName({ ...FIRST, title: SECOND.title }) && p.record.metadata?.title === SECOND.title; }, "accepted");
  }, 30_000);
});
