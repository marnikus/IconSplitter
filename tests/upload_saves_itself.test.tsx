// @vitest-environment happy-dom
// upload_saves_itself.test.tsx — another name or another look given to an icon in SVG to upload reaches its finished files in
// the database without a click (2027-01-01, docs/current/sor/library-saves-itself.md; user: "some changes require the approve
// to DB resaving. do not ask user do this"). The app and the real database code: helpers/uploadapp.tsx.
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import type { ExportedItem } from "../src/lib/stockupload/types";
import { sha256HexText } from "../src/lib/upload/hash";
import { DEFAULT_UPLOAD_SETTINGS, type UploadSettings } from "../src/lib/upload/settings";
import { goOnFollowing, stopFollowing } from "../src/library/filefollow";
import { textGiven } from "../src/stockupload/giveback";
import { cachedMeta, rememberMeta } from "../src/upload/metacache";
import { saveUploadSettings } from "../src/upload/settingsstore";
import { setUploadName } from "../src/upload/uploadnamestore";
import { click, db, files, FIRST, idOf, named, nameOf, note, packageOf, q, SECOND, sent, start, SVG, text, uploadApp } from "./helpers/uploadapp";
import { settle, waitUntil } from "./helpers/quiet";

vi.mock("../src/batch/store", async (importOriginal) => ({ ...await importOriginal<typeof import("../src/batch/store")>(), saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) }));

const look = (patch: Partial<UploadSettings>) => saveUploadSettings({ defaults: { ...DEFAULT_UPLOAD_SETTINGS, ...patch }, overrides: {}, applied: {} });
const give = (n: string, name: string | null) => act(async () => { setUploadName(idOf(n), name, n); });
const hashOf = async (n: string) => `sha256:${await sha256HexText(SVG(n))}`;
const saved = (n: string) => waitUntil(() => note(n) === "✓ In DB", `${n} is saved`, 9000);
const settingsOf = async (n: string) => ((await db.post("/library/packages/records", { ids: [idOf(n)] })).records as Record<string, { settings: { effective: UploadSettings } }>)[idOf(n)].settings.effective;

describe("an icon's finished files follow its name and its look", () => {
  uploadApp();

  it("another name: saved once under it, with the text they have; the other icon is left alone", async () => {
    await db.post("/library/packages/put", { items: [await files("cat", FIRST, "First_name"), await files("dog")] });
    await give("cat", "First_name");
    await start("cat", "dog");
    await saved("cat");
    db.calls.length = 0;
    await give("cat", "A cat for menus");
    await waitUntil(() => note("cat") === "↻ Saving by itself", "nothing to click");
    expect(q(`upload-db-${idOf("cat")}`)!.tagName).toBe("SMALL");
    await named("cat", "A_cat_for_menus");
    expect((await packageOf("cat")).record.metadata).toMatchObject({ title: FIRST.title, state: "accepted" });
    await settle(600);
    expect([sent(), (await packageOf("dog")).stem]).toEqual([[idOf("cat")], "dog"]);
  }, 30_000);

  it("another look, chosen for all: every finished icon is made with it, its text and name stay", async () => {
    look({ strokePx: 7, background: "#ffeecc" });
    await db.post("/library/packages/put", { items: [await files("cat", FIRST, nameOf(FIRST)), await files("dog")] });
    await give("cat", nameOf(FIRST));
    await start("cat", "dog");
    await saved("cat"); await saved("dog");
    expect([(await settingsOf("cat")).strokePx, (await settingsOf("dog")).background]).toEqual([7, "#ffeecc"]);
    expect(await packageOf("cat")).toMatchObject({ stem: nameOf(FIRST), record: { metadata: { title: FIRST.title } } });
  }, 30_000);

  it("stopped: the row has its button again and the line says what waits; ▶ Go on saves it", async () => {
    await db.post("/library/packages/put", { items: [await files("cat"), await files("dog")] });
    await start("cat", "dog");
    await saved("cat");
    db.calls.length = 0;
    await act(async () => { stopFollowing(); });
    await give("cat", "A cat for menus");
    await waitUntil(() => note("cat") === "↻ Changed · save to DB", "the button");
    await waitUntil(() => /1 icon with another name or look .*stopped/.test(text("upload-files-follow")), "the line", 8000);
    expect(sent()).toEqual([]);
    await act(async () => { goOnFollowing(); });
    await named("cat", "A_cat_for_menus");
  }, 30_000);

  it("a draft of a text beside finished files is nothing to save, and no question", async () => {
    rememberMeta(await hashOf("cat"), { state: "generated", meta: SECOND });
    await db.post("/library/packages/put", { items: [await files("cat", FIRST, nameOf(FIRST)), await files("dog")] });
    await give("cat", nameOf(FIRST));
    await start("cat", "dog");
    await saved("cat");
    await settle(600);
    expect([sent(), (await packageOf("cat")).record.metadata?.title]).toEqual([[], FIRST.title]);
  }, 30_000);

  it("a window of the app with older settings than the stored ones saves nothing over the newer", async () => {
    await db.post("/library/packages/put", { items: [await files("cat"), await files("dog")] });
    await start("cat", "dog");
    await saved("cat");
    look({ strokePx: 7 }); // another window chose it
    db.calls.length = 0;
    await give("dog", "A dog");
    await settle(900);
    expect(sent()).toEqual([]);
  }, 30_000);

  it("a text accepted on the Upload tab is the row's text too: no older one is saved over it", async () => {
    rememberMeta(await hashOf("cat"), { state: "accepted", meta: FIRST });
    await db.post("/library/packages/put", { items: [await files("cat", FIRST, nameOf(FIRST)), await files("dog")] });
    await give("cat", nameOf(FIRST));
    await start("cat", "dog");
    await saved("cat");
    const item = { id: idOf("cat"), recordPath: "icons/cat/export/export.json", record: { pair: { dir: "icons/cat" }, source: { svgPath: "icons/cat/cat.svg", fingerprint: await hashOf("cat") } } } as unknown as ExportedItem;
    await act(async () => { await textGiven(item, SECOND, () => undefined); });
    expect(cachedMeta(await hashOf("cat"))?.meta.title).toBe(SECOND.title);
    await click(`upload-row-${idOf("cat")}`);
    await waitUntil(() => (q(`upload-meta-title-${idOf("cat")}`) as HTMLInputElement | null)?.value === SECOND.title, "the row shows it");
  }, 30_000);
});
