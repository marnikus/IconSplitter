// @vitest-environment happy-dom
// icon_indexing_database.test.ts — "Icons indexing" in the SVG builder on 🗄 Database (2026-12-28,
// docs/current/sor/database-without-folders.md): each icon's similarity index is saved in the database, with no folder; it
// is there again at the next start, and an icon that has one is not indexed twice. The real database code answers.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { indexingActions } from "../src/svgBuilder/actions/indexing";
import type { BuilderActionContext } from "../src/svgBuilder/actiontypes";
import { setIndexRuntime } from "../src/svgBuilder/indexer/runtime";
import type { LibraryIconSummary } from "../src/lib/library/client";
import { discoveryFromLibrary } from "../src/svgBuilder/librarysource";
import { drawing, realLibrary, savedIcon, type RealLibrary } from "./helpers/reallibrary";
import { waitUntil } from "./helpers/quiet";

let db: RealLibrary, embedded: string[];
beforeEach(async () => {
  localStorage.clear(); embedded = [];
  db = await realLibrary();
  await db.post("/library/icons/put", { icons: [savedIcon("apple"), savedIcon("bread")] });
  vi.stubGlobal("fetch", vi.fn(db.fetch));
  setIndexRuntime({
    render: async () => ({ rgba: new Uint8ClampedArray(4), width: 1, height: 1 }),
    createEmbedder: async () => ({ load: async () => undefined, dispose: () => undefined,
      embed: async (input) => { embedded.push(input.id); return { image: Float32Array.from([1, 0]), text: Float32Array.from([0, 1]) }; } }),
  });
});
afterEach(() => { setIndexRuntime(null); vi.unstubAllGlobals(); db.close(); });

/** The builder after its icons were read from the database. */
async function builder(): Promise<{ ctx: BuilderActionContext; said: string[] }> {
  const { icons } = await db.post<{ icons: LibraryIconSummary[] }>("/library/icons/list"), { indexes } = await db.post<{ indexes: Record<string, unknown> }>("/library/icons/indexes");
  const discovery = discoveryFromLibrary(icons, indexes), said: string[] = [];
  const ctx = { model: { root: null, libraryRepo: {}, discovery }, repository: { readSvg: async () => drawing(1) },
    assets: discovery.assets, index: discovery.index, dispatch: () => undefined, say: (m: string) => { said.push(m); } } as unknown as BuilderActionContext;
  return { ctx, said };
}
async function index(): Promise<string> {
  const { ctx, said } = await builder();
  indexingActions(() => ctx).startIndexing();
  await waitUntil(() => said.length > 0, "the run is over");
  return said[0];
}

it("the index is in the database, is read back at the next start, and no icon is indexed twice", async () => {
  const before = (await db.post<{ icons: Array<{ updatedAt: string }> }>("/library/icons/list")).icons.map((i) => i.updatedAt);
  expect(await index()).toBe("Icons indexing done — 2 indexed · 0 already up to date");
  const { indexes } = await db.post<{ indexes: Record<string, object> }>("/library/icons/indexes");
  expect(Object.keys(indexes).sort()).toEqual(["apple", "bread"]);
  expect(await index()).toBe("Icons indexing done — 0 indexed · 2 already up to date");
  expect([...embedded].sort()).toEqual(["apple", "bread"]);
  // it is made from the icon: no sheet and no finished file is old because of it
  expect((await db.post<{ icons: Array<{ updatedAt: string }> }>("/library/icons/list")).icons.map((i) => i.updatedAt)).toEqual(before);
  expect(db.asked.filter((at) => /folder/.test(at))).toEqual([]);
});

it("an icon that left the database meanwhile is counted as failed, the others are saved", async () => {
  const { ctx, said } = await builder();
  await db.post("/library/icons/remove", { ids: ["bread"] });
  indexingActions(() => ctx).startIndexing();
  await waitUntil(() => said.length > 0, "the run is over");
  expect(said[0]).toBe("Icons indexing done — 1 indexed · 0 already up to date · 1 failed");
});
