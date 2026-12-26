// library_shared_settings.test.ts — the Upload tab's list names the export settings its records share (2026-12-26,
// docs/current/sor/library-db-speed.md): 26 MB of answer became 6. The page puts them back, so a record is whole for
// everything that reads or rewrites it — a record saved again must never carry only the name.
import { afterEach, describe, expect, it, vi } from "vitest";
import { listPackages } from "../src/lib/library/client";
import { openPackageRoot } from "../src/library/packagestore";
import { probePath, readTextAt, writeFileOverwrite } from "../src/lib/fs";

const SETTINGS = { fingerprint: "s1", effective: { background: "#fff" } };
const row = (id: string, settings: unknown) => ({
  id, kind: "icon", exportDir: `day/${id}/export`, stem: id, svgBytes: 10, epsBytes: 0, sheet: null, updatedAt: "2026-12-26T00:00:00.000Z",
  record: { v: 1, uploadName: id, settings, outputs: { svg: { path: `${id}.svg` } } },
});
let asked: Array<{ path: string; body: Record<string, unknown> }> = [];
function helper(list: object): void {
  asked = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    asked.push({ path, body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown> });
    const value = path.endsWith("/list") ? list : path.endsWith("/files") ? { files: { svg: "<svg/>", epsBase64: null } } : { saved: 1 };
    return new Response(JSON.stringify({ ok: true, ...value }), { status: 200 });
  }));
}
afterEach(() => { vi.unstubAllGlobals(); });

const named = { packages: [row("a", { same: "h1", fingerprint: "s1" }), row("b", { same: "h1", fingerprint: "s1" }), row("c", { fingerprint: "short" })], settings: { h1: SETTINGS } };

describe("the packages' shared settings", () => {
  it("are put back into every record that names them", async () => {
    helper(named);
    const got = await listPackages();
    if (!got.ok) throw new Error(got.reason);
    expect(asked[0].body).toEqual({ shared: true });
    expect(got.value.packages.map((p) => (p.record as { settings: unknown }).settings)).toEqual([SETTINGS, SETTINGS, { fingerprint: "short" }]);
  });
  it("an older helper's list, whole and without them, is taken as it is", async () => {
    helper({ packages: [row("a", SETTINGS)] });
    const got = await listPackages();
    expect(got).toMatchObject({ ok: true, value: { packages: [{ id: "a", record: { settings: SETTINGS } }] } });
  });
  it("a record the Upload tab writes again is saved whole", async () => {
    helper(named);
    const got = await openPackageRoot();
    if (!got.ok) throw new Error(got.reason);
    const record = JSON.parse((await readTextAt(got.root, "day/a/export/export.json"))!) as Record<string, unknown>;
    await writeFileOverwrite((await probePath(got.root, "day/a/export"))!, "export.json", new Blob([JSON.stringify({ ...record, metadata: { state: "accepted" } })]));
    const put = asked.find((c) => c.path === "/library/packages/put")!.body as { items: Array<{ record: unknown }> };
    expect(put.items[0].record).toMatchObject({ settings: SETTINGS, metadata: { state: "accepted" } });
  });
});
