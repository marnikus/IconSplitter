// statedb.ts — the real helper code with a real SQLite file behind `fetch`, for tests of what the app saves
// (2026-12-24, docs/current/sor/state-database.md). `down`: nobody answers; `old`: a helper of the version before.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { vi } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { createDatabases } from "../../tools/bridge/library/databases.mjs";
// @ts-expect-error — a plain .mjs module of the helper
import { closeLibraries, handleLibrary } from "../../tools/bridge/library/routes.mjs";

export interface StateHelper {
  down: boolean; old: boolean;
  /** Where its database is. */
  dir: string;
  /** Every request that arrived: its route and body. */
  calls: Array<{ url: string; body: Record<string, unknown> }>;
  fetch: (input: string, init?: RequestInit) => Promise<Response>;
  /** The database's text of a store ("" = removed); undefined = never saved. */
  text: (key: string) => Promise<string | undefined>;
  post: (url: string, body?: unknown) => Promise<Record<string, unknown>>;
  /** The helper ends; the next request finds it started anew. */
  restart: () => Promise<void>;
  close: () => Promise<void>;
}

export function startStateHelper(): StateHelper {
  const dir = mkdtempSync(path.join(tmpdir(), "state-app-"));
  const databases: unknown = createDatabases({ defaultFile: path.join(dir, "library.sqlite"), settings: path.join(dir, "databases.json") });
  const answer = async (method: string, url: string, raw: string): Promise<Response> => {
    let out = new Response("{}", { status: 500 });
    const json = (_res: unknown, status: number, value: unknown) => { out = new Response(JSON.stringify(value), { status }); return 0; };
    await handleLibrary({ method }, {}, url, { readBody: async () => raw, json, databases });
    return out;
  };
  const helper: StateHelper = {
    down: false, old: false, dir, calls: [],
    fetch: async (input, init) => {
      const url = new URL(input).pathname, raw = typeof init?.body === "string" ? init.body : "";
      if (helper.down) throw new TypeError("Failed to fetch");
      helper.calls.push({ url, body: raw === "" ? {} : JSON.parse(raw) as Record<string, unknown> });
      if (helper.old && url.startsWith("/library/state")) return new Response(JSON.stringify({ reason: "not found" }), { status: 404 });
      return answer(init?.method ?? "GET", url, raw);
    },
    text: async (key) => ((await helper.post("/library/state/get")).docs as Record<string, { text: string }>)[key]?.text,
    post: async (url, body = {}) => await (await answer("POST", url, JSON.stringify(body))).json() as Record<string, unknown>,
    restart: async () => { await closeLibraries(); },
    close: async () => { await closeLibraries(); rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); },
  };
  vi.stubGlobal("fetch", helper.fetch);
  return helper;
}
