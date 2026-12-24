// svg_db_note.test.tsx — the small note in Generate SVG's rows: in the library database, not in it, or changed since it
// was saved (2026-12-24, docs/current/sor/library-db-note.md). The database here is an in-memory stand-in.
import { FOG, COURT, SAVED_SVG, click, installSvgPanelHooks, makeRoot, mount, q, stored, text, unmountPanel } from "./helpers/svgpanel";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { styleRowId } from "../src/lib/svgstyles";
import { parsePairMeta, serializePairMeta, withVersion } from "../src/lib/pairmeta";
import { resetDbNotes } from "../src/library/dbnotes";
import { setLibraryMode } from "../src/state/librarymode";
import { resetStylePrefs } from "../src/svg/styles";
import { writeReviewsToFiles } from "../src/svg/reviewundo";
import { writeSvgMarkup } from "../src/svg/svgedit";
import type { DirHandleLike } from "../src/lib/fs";
import { useLibraryApprovalSync } from "../src/library/approvalsync";
import { createRoot } from "react-dom/client";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { svgVersion } from "./helpers/svgpair";
import { waitUntil } from "./helpers/quiet";

installSvgPanelHooks();
interface Kept { version: number; fingerprint: string; svg: string }
let db: Map<string, Kept>, refuse: string | null, missing: boolean;
beforeEach(() => {
  db = new Map(); refuse = null; missing = false; resetDbNotes(); resetStylePrefs(); setLibraryMode("database");
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const at = new URL(url, "http://localhost").pathname, body = JSON.parse(String(init?.body ?? "{}")) as { icons?: (Kept & { id: string })[]; ids?: string[] };
    const say = (value: object, status = 200) => new Response(JSON.stringify({ ok: status === 200, ...value }), { status });
    if (at === "/library/icons/saved") return missing ? say({}, 404) : say({ icons: Object.fromEntries([...db].map(([id, i]) => [id, [i.version, i.fingerprint, "2026-12-24T19:42:03.780Z"]])) });
    if (at === "/library/icons/svg") return say({ svgs: Object.fromEntries(body.ids!.map((id) => [id, db.get(id)?.svg])) });
    if (at === "/library/icons/put") { if (refuse !== null) return say({ reason: refuse }, 500); for (const i of body.icons!) db.set(i.id, i); return say({ saved: body.icons!.length }); }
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
const arch = (root: FakeDir) => root.children.get("architecture") as FakeDir;
/** The editor's writer; the disk gives a written file a new time, which the fake one does not do itself. */
const write = (root: FakeDir, markup: string) => act(async () => {
  (arch(root).children.get("fog_AI.svg") as FakeFile).mtime += 1000;
  await writeSvgMarkup(root as unknown as DirHandleLike, "architecture/fog_AI.svg", markup);
});

describe("the note on a row", () => {
  it("not in the database → approved, it is in it → edited, it has changed → one click saves it again", async () => {
    const root = await makeRoot();
    await withFollower(); await mount(root);
    await says("Not in DB"); await says("Not in DB", COURT);
    expect(note()!.tagName).toBe("SPAN"); // not approved yet: ✓ Approve is what saves it
    await click(q(`[data-testid="svg-approve-${FOG}"]`)!);
    await says("✓ In DB");
    expect(db.get(FOG)!.svg).toBe(SAVED_SVG);
    expect(note()!.title).toContain("v1");
    await write(root, SAVED_SVG.replace("M2 2h20", "M3 3h18"));
    await says("↻ Changed · save to DB");
    await click(note()!);
    await says("✓ In DB");
    expect(db.get(FOG)!.svg).toContain("M3 3h18");
    await click(q(`[data-testid="svg-decline-${FOG}"]`)!);
    await waitUntil(() => !db.has(FOG), "declined: out of the database");
  });
  it("an edit that is undone is no change", async () => {
    const root = await makeRoot();
    await withFollower(); await mount(root);
    await click(q(`[data-testid="svg-approve-${FOG}"]`)!); await says("✓ In DB");
    await write(root, SAVED_SVG.replace("24 24", "24 25")); await says("↻ Changed · save to DB");
    await write(root, SAVED_SVG); await says("✓ In DB");
  });
  it("an approved icon that was never saved offers it; a refusal is said on the row", async () => {
    const root = await makeRoot();
    setLibraryMode("folder"); await withFollower(); await mount(root);
    await click(q(`[data-testid="svg-approve-${FOG}"]`)!); await says("Not in DB");
    expect(note()!.tagName).toBe("SPAN"); // on Folders nothing is saved to the database
    expect(note()!.title).toContain("Database");
    await act(async () => setLibraryMode("database"));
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
