// @vitest-environment node
// bridge_library_removed_icons.test.ts — which icons the database took out, and when (2026-12-30, tools/bridge/library/links.mjs,
// docs/current/sor/library-db-note.md). A ✓ Approve whose save waits to be tried again (src/library/approvalretry.ts) asks first:
// an icon declined or removed after the click stays out — the database's decision stands. An id that stands for another
// icon (aliases.mjs) answers for that icon.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { openLibrary } from "../tools/bridge/library/db.mjs";
// @ts-expect-error — a plain .mjs module of the helper
import { closeLibraries, handleLibrary } from "../tools/bridge/library/routes.mjs";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M1 1h9"/></svg>';
const icon = (id: string) => ({ id, name: id, label: `The ${id}`, svg: SVG, version: 1, fingerprint: "1:1", tags: [], sourcePath: `icons/${id}/${id}.svg` });

let dir: string, l: any;
beforeEach(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "removed-"));
  l = (await openLibrary(path.join(dir, "library.sqlite"))).lib;
  l.putIcons(["a", "b", "c"].map(icon));
});
afterEach(() => { l.close(); rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); });

describe("the icons the database took out", () => {
  it("names each asked one that was taken out: when, and whether it was declined; an alias answers for its icon", () => {
    l.takeOut({ ids: ["a"], declined: ["a"] });
    l.takeOut({ ids: ["b"] });
    l.putAliases({ x: "a" });
    const got = l.iconsTakenOut(["a", "b", "c", "x", "nope"]);
    expect(Object.keys(got).sort()).toEqual(["a", "b", "x"]);
    expect(got.a).toMatchObject({ declined: true });
    expect(got.b).toMatchObject({ declined: false });
    expect(got.x).toEqual(got.a);
    expect(Date.parse(got.a.at)).toBeGreaterThan(Date.parse("2026-01-01"));
  });

  it("one that came back is not taken out any more", () => {
    l.takeOut({ ids: ["a"], declined: ["a"] });
    l.restoreRemoved({ icons: ["a"], packages: ["a"] });
    expect(l.iconsTakenOut(["a"])).toEqual({});
  });
});

describe("POST /library/icons/removed", () => {
  it("is answered from the database: { removed: { id: { at, declined } } }", async () => {
    l.takeOut({ ids: ["c"], declined: ["c"] });
    let out: { status: number; body: Record<string, unknown> } = { status: 0, body: {} };
    const json = (_res: unknown, status: number, value: Record<string, unknown>) => { out = { status, body: value }; return 0; };
    await handleLibrary({ method: "POST" }, {}, "/library/icons/removed", { readBody: async () => JSON.stringify({ ids: ["a", "c"] }), json, file: path.join(dir, "library.sqlite") });
    await closeLibraries();
    expect(out.status).toBe(200);
    expect(Object.keys(out.body.removed as object)).toEqual(["c"]);
    expect((out.body.removed as Record<string, { declined: boolean }>).c.declined).toBe(true);
  });
});
