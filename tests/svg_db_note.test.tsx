// svg_db_note.test.tsx — the small note in Generate SVG's rows: in the library database, not in it, or changed since it
// was saved (2026-12-24, docs/current/sor/library-db-note.md). The note is about files, so the tab works on 📁 Folders
// (2026-12-28; 🗄 Database: svg_database_work). The database here is an in-memory stand-in.
import { FOG, COURT, SAVED_SVG, click, installSvgPanelHooks, makeRoot, mount, q, stored, text, unmountPanel } from "./helpers/svgpanel";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { styleRowId } from "../src/lib/svgstyles";
import { parsePairMeta, serializePairMeta, withVersion } from "../src/lib/pairmeta";
import { resetApprovalRetry } from "../src/library/approvalretry";
import { autoSaveTiming, resetAutoSave } from "../src/library/autosave";
import { resetDbNotes } from "../src/library/dbnotes";
import { setLibraryMode } from "../src/state/librarymode";
import { HistoryProvider } from "../src/state/HistoryProvider";
import { SVG_HANDLE_KEY } from "../src/state/handlekeys";
import SvgPanel from "../src/svg/SvgPanel";
import { resetStylePrefs } from "../src/svg/styles";
import { writeReviewsToFiles } from "../src/svg/reviewundo";
import { writeSvgMarkup } from "../src/svg/svgedit";
import type { DirHandleLike } from "../src/lib/fs";
import { announceLibraryChanged, useLibraryApprovalSync } from "../src/library/approvalsync";
import { createRoot } from "react-dom/client";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { svgVersion } from "./helpers/svgpair";
import { waitUntil } from "./helpers/quiet";

installSvgPanelHooks();
interface Kept { version: number; fingerprint: string; svg: string }
let db: Map<string, Kept>, refuse: string | null, missing: boolean, puts: number;
beforeEach(() => {
  db = new Map(); refuse = null; missing = false; puts = 0; autoSaveTiming.quietMs = 40; resetAutoSave(); resetApprovalRetry(); resetDbNotes(); resetStylePrefs(); setLibraryMode("folder");
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const at = new URL(url, "http://localhost").pathname, body = JSON.parse(String(init?.body ?? "{}")) as { icons?: (Kept & { id: string })[]; ids?: string[] };
    if (at === "/library/status") return new Response(JSON.stringify({ ok: true, available: !missing, path: "library.sqlite", counts: { icons: db.size, templates: 0, artboards: 0, usage: 0 } }), { status: 200 });
    const say = (value: object, status = 200) => new Response(JSON.stringify({ ok: status === 200, ...value }), { status });
    if (at === "/library/icons/saved") return missing ? say({}, 404) : say({ icons: Object.fromEntries([...db].map(([id, i]) => [id, [i.version, i.fingerprint, "2026-12-24T19:42:03.780Z"]])) });
    if (at === "/library/icons/svg") return say({ svgs: Object.fromEntries(body.ids!.map((id) => [id, db.get(id)?.svg])) });
    if (at === "/library/icons/put") { if (refuse !== null) return say({ reason: refuse }, 500); puts += 1; for (const i of body.icons!) db.set(i.id, i); return say({ saved: body.icons!.length }); }
    if (at === "/library/icons/remove") { for (const id of body.ids!) db.delete(id); return say({ removed: 1 }); }
    return say({ data: [] });
  }));
});
const note = (id = FOG) => q(`[data-testid="svg-db-${id}"]`);
const says = (words: string, id = FOG) => waitUntil(() => note(id)?.textContent === words, `the note says “${words}” (it says “${note(id)?.textContent}”)`, 6000);

/** The shell's follower of approvals beside the panel (LibraryModeSwitch mounts it in the app). */
function Follower() { useLibraryApprovalSync(); return null; }
async function withFollower(): Promise<void> {
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<Follower />));
}
/** The folder with fog approved while no database answered. */
async function approvedBefore(): Promise<FakeDir> {
  const root = await makeRoot();
  missing = true;
  await withFollower(); await mount(root);
  await click(q(`[data-testid="svg-approve-${FOG}"]`)!);
  await waitUntil(() => /approved/i.test(text(`[data-testid="svg-review-${FOG}"]`)), "approved");
  // 2026-12-30: the click that did not reach the database is not lost in silence — the row says so, and it is tried again
  await waitUntil(() => note()?.textContent === "Not in DB · not saved — the helper has no library database · trying again", `the row says the approval waits (it says “${note()?.textContent}”)`);
  expect([note()!.tagName, puts]).toEqual(["BUTTON", 0]);
  await unmountPanel();
  missing = false; resetDbNotes(); resetAutoSave(); resetApprovalRetry();
  return root;
}
const arch = (root: FakeDir) => root.children.get("architecture") as FakeDir;
/** The editor's writer; the disk gives a written file a new time, which the fake one does not do itself. */
const write = (root: FakeDir, markup: string) => act(async () => {
  (arch(root).children.get("fog_AI.svg") as FakeFile).mtime += 1000;
  await writeSvgMarkup(root as unknown as DirHandleLike, "architecture/fog_AI.svg", markup);
});

describe("the note on a row", () => {
  it("not in the database → approved, it is in it → edited, it has changed → it is saved again by itself", async () => {
    const root = await makeRoot();
    await withFollower(); await mount(root);
    await says("Not in DB"); await says("Not in DB", COURT);
    expect(note()!.tagName).toBe("SPAN"); // not approved yet: ✓ Approve is what saves it
    await click(q(`[data-testid="svg-approve-${FOG}"]`)!);
    await says("✓ In DB");
    expect(db.get(FOG)!.svg).toBe(SAVED_SVG);
    expect(note()!.title).toContain("v1");
    await write(root, SAVED_SVG.replace("M2 2h20", "M3 3h18"));
    await says("↻ Changed · saving to DB…"); // 2026-12-26, user: "if an approved icon was changed it should be updated in the DB automatically"
    expect(note()!.className).toContain("changed");
    await says("✓ Updated in DB");
    expect(note()!.className).toContain("in");
    expect(db.get(FOG)!.svg).toContain("M3 3h18");
    expect(puts).toBe(2); // the approval and the change, each once
    await click(q(`[data-testid="svg-decline-${FOG}"]`)!);
    await waitUntil(() => !db.has(FOG), "declined: out of the database");
  });
  it("an edit that is undone is no change", async () => {
    const root = await makeRoot();
    await withFollower(); await mount(root);
    await click(q(`[data-testid="svg-approve-${FOG}"]`)!); await says("✓ In DB");
    autoSaveTiming.quietMs = 400;
    await write(root, SAVED_SVG.replace("24 24", "24 25")); await says("↻ Changed · saving to DB…");
    await write(root, SAVED_SVG); await says("✓ In DB");
    await act(async () => { await new Promise((r) => setTimeout(r, 600)); });
    expect(puts).toBe(1); // only the approval
  });
  it("a change of an icon that is not approved waits for ✓ Approve", async () => {
    const root = await makeRoot();
    await withFollower(); await mount(root);
    await click(q(`[data-testid="svg-approve-${FOG}"]`)!); await says("✓ In DB");
    const kept = db.get(FOG)!;
    await click(q(`[data-testid="svg-needs-review-${FOG}"]`)!); await says("Not in DB");
    db.set(FOG, kept); // as if another window had saved it
    await write(root, SAVED_SVG.replace("M2 2h20", "M3 3h18"));
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
    expect(puts).toBe(1);
  });
  it("a folder with other, older files (a copy) never writes over the database by itself: the button stays", async () => {
    const root = await approvedBefore();
    db.set(FOG, { version: 1, fingerprint: "9:9", svg: "<svg>newer in the database</svg>" });
    await mount(root);
    await says("↻ Changed · save to DB");
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
    expect(puts).toBe(0);
    expect(note()!.tagName).toBe("BUTTON");
    await click(note()!); await says("✓ In DB");
  });
  it("several changes one after another are one save", async () => {
    const root = await makeRoot();
    await withFollower(); await mount(root);
    await click(q(`[data-testid="svg-approve-${FOG}"]`)!); await says("✓ In DB");
    autoSaveTiming.quietMs = 300;
    for (const n of [3, 4, 5]) await write(root, SAVED_SVG.replace("M2 2h20", `M${n} ${n}h18`));
    await says("✓ Updated in DB");
    expect(db.get(FOG)!.svg).toContain("M5 5h18");
    expect(puts).toBe(2);
  });
  it("a change taken back in the database's history stays taken back", async () => {
    const root = await makeRoot();
    await withFollower(); await mount(root);
    await click(q(`[data-testid="svg-approve-${FOG}"]`)!); await says("✓ In DB");
    const first = db.get(FOG)!;
    await write(root, SAVED_SVG.replace("M2 2h20", "M3 3h18")); await says("✓ Updated in DB");
    db.set(FOG, first); // 🕘 History → Revert, or another database
    await act(async () => announceLibraryChanged());
    await says("↻ Changed · save to DB");
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
    expect(db.get(FOG)).toBe(first);
    expect(puts).toBe(2);
  });
  it("a save that is refused is said on the row, and is tried again by itself", async () => {
    const root = await makeRoot();
    await withFollower(); await mount(root);
    await click(q(`[data-testid="svg-approve-${FOG}"]`)!); await says("✓ In DB");
    refuse = "the disk is full"; autoSaveTiming.againMs = 500;
    await write(root, SAVED_SVG.replace("M2 2h20", "M3 3h18"));
    await waitUntil(() => /Changed · not saved — the disk is full/.test(note()?.textContent ?? ""), "the reason is on the row");
    expect(note()!.tagName).toBe("BUTTON");
    refuse = null;
    await says("✓ Updated in DB");
    expect(db.get(FOG)!.svg).toContain("M3 3h18");
  });
  it("an approved icon that was never saved offers it; a refusal is said on the row", async () => {
    await mount(await approvedBefore());
    await says("Not in DB · save");
    refuse = "the disk is full";
    await click(note()!);
    await waitUntil(() => /Not saved.*the disk is full/.test(note()?.textContent ?? ""), "the reason is on the row");
    refuse = null;
    await click(note()!);
    await says("✓ In DB");
  });
  it("says nothing when the database does not answer", async () => {
    missing = true;
    await mount(await makeRoot());
    await waitUntil(() => text(`[data-testid="svg-review-${FOG}"]`) !== "", "rows");
    expect(note()).toBeNull();
  });
});

describe("an approved icon follows its changes into the database", () => {
  it("another version is chosen: that drawing is saved", async () => {
    const root = await makeRoot(), dir = arch(root), third = SAVED_SVG.replace("M2 2h20", "M7 7h7");
    const pair = parsePairMeta((dir.children.get("fog_AI.svg.json") as FakeFile).text);
    if (!pair.ok) throw new Error("the pair file is damaged");
    dir.children.set("fog_AI_v3.svg", new FakeFile("fog_AI_v3.svg", third.length, 3300, third));
    dir.children.set("fog_AI.svg.json", new FakeFile("fog_AI.svg.json", 10, 3300, serializePairMeta(withVersion(pair.meta, svgVersion("architecture/fog_AI_v3.svg", { version: 3 })))));
    await withFollower(); await mount(root);
    await click(q(`[data-testid="svg-approve-${FOG}"]`)!); await says("✓ In DB");
    expect(db.get(FOG)).toMatchObject({ version: 3, svg: third });
    await click(q(`[data-testid="svg-ver-chip-${FOG}-1"]`)!);
    await says("✓ Updated in DB");
    expect(db.get(FOG)).toMatchObject({ version: 1, svg: SAVED_SVG });
    expect(note()!.title).toContain("v1");
  });
  it("a file written while another tab is shown (its Undo) is saved too", async () => {
    const root = await makeRoot(), place = document.body.appendChild(document.createElement("div")), ui = createRoot(place);
    stored.set(SVG_HANDLE_KEY, { source: root });
    const show = (active: boolean) => act(async () => { ui.render(<HistoryProvider><SvgPanel active={active} /></HistoryProvider>); });
    const inPlace = (sel: string) => place.querySelector(sel) as HTMLElement | null;
    await withFollower(); await show(true);
    await waitUntil(() => inPlace(`[data-testid="svg-approve-${FOG}"]`) !== null, "the rows");
    await click(inPlace(`[data-testid="svg-approve-${FOG}"]`)!);
    await waitUntil(() => inPlace(`[data-testid="svg-db-${FOG}"]`)?.textContent === "✓ In DB", "saved");
    await show(false);
    await write(root, SAVED_SVG.replace("M2 2h20", "M3 3h18"));
    await waitUntil(() => db.get(FOG)!.svg.includes("M3 3h18"), "the hidden tab's icon is saved");
    expect(puts).toBe(2);
    await show(true);
    await waitUntil(() => inPlace(`[data-testid="svg-db-${FOG}"]`)?.textContent === "✓ Updated in DB", "the row says so");
    await act(async () => ui.unmount());
  });
});

describe("a decision that names its pair file", () => {
  it("writes nothing in a folder that has no such file (Undo after another folder was opened)", async () => {
    const other = new FakeDir("other_root");
    stored.set("__svg__", { source: other });
    const at = { handleKey: "__svg__", metaPath: "architecture/fog_AI.svg.json" };
    expect(await writeReviewsToFiles([{ id: "pair_elsewhere", review: "approved", at }])).toBe(false);
    expect([...other.children.keys()]).toEqual([]);
  });
});

describe("a style row", () => {
  it("is saved when it is approved, as its base row is", async () => {
    const STYLE = "bold_geometric", SID = styleRowId(FOG, STYLE), rel = `architecture/_${STYLE}`, name = `fog_AI_${STYLE}`;
    const root = await makeRoot(), dir = new FakeDir(`_${STYLE}`), add = (file: string, text: string) => dir.children.set(file, new FakeFile(file, text.length, 3300, text));
    arch(root).children.set(`_${STYLE}`, dir);
    add(`${name}.png`, "s"); add(`${name}_01.png`, "s1");
    await withFollower(); await mount(root);
    await click(q(`[data-testid=svg-check-${FOG}]`)!); await click(q("[data-testid=svg-register-styles]")!); // the app writes the style's pair file
    await waitUntil(() => dir.children.has(`${name}.svg.json`), "the style is registered");
    const pair = parsePairMeta((dir.children.get(`${name}.svg.json`) as FakeFile).text);
    if (!pair.ok) throw new Error("the style's pair file is damaged");
    add(`${name}.svg`, SAVED_SVG); add(`${name}.svg.json`, serializePairMeta(withVersion(pair.meta, svgVersion(`${rel}/${name}.svg`, { version: 1 }))));
    await unmountPanel(); await mount(root);
    await click(q("[data-testid=svg-style-select]")!);
    await click(q(`[data-testid=svg-style-opt-${STYLE}]`)!);
    await says("Not in DB", SID);
    await click(q(`[data-testid="svg-approve-${SID}"]`)!);
    await says("✓ In DB", SID);
    expect(db.get(SID)!.svg).toBe(SAVED_SVG);
    await click(q("[data-testid=hist-undo]")!); await says("Not in DB", SID);
    await click(q("[data-testid=hist-redo]")!); await says("✓ In DB", SID);
    await unmountPanel();
  });
});
