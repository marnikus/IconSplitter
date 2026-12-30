// reallibrary.ts — the helper's real library (SQLite on a temp file, its own routes) behind `fetch`, in the test's own
// process (2026-12-28): what the app does on 🗄 Database is tried against the database it will meet, not against made-up
// answers. The routes' own tests are bridge_library_*.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
// @ts-expect-error — a plain .mjs module of the helper
import { closeLibraries, handleLibrary } from "../../tools/bridge/library/routes.mjs";

export interface RealLibrary {
  /** Asks a route itself, unnoted: to fill the database and to look into it. */
  post: <T = Record<string, unknown>>(at: string, body?: object) => Promise<T>;
  /** Every request's address, in order. */
  asked: string[];
  /** The helper does not answer at all. */
  down: boolean;
  fetch: typeof fetch;
  close: () => void;
}

export async function realLibrary(): Promise<RealLibrary> {
  const dir = mkdtempSync(path.join(tmpdir(), "library-real-")), file = path.join(dir, "library.sqlite");
  const ask = async (at: string, method: string, body: string): Promise<Response> => {
    let answer = new Response("{}", { status: 500 });
    const json = (_res: unknown, status: number, value: unknown) => { answer = new Response(JSON.stringify(value), { status }); };
    const bytes = (_res: unknown, status: number, value: Uint8Array, type = "application/json") => { answer = new Response(new Blob([new Uint8Array(value)], { type }), { status, headers: { "content-type": type } }); };
    await (handleLibrary as (...a: unknown[]) => Promise<void>)({ method }, {}, at, { file, readBody: async () => body, json, bytes });
    return answer;
  };
  const real: RealLibrary = {
    asked: [], down: false,
    post: async (at, body = {}) => {
      const out = await ask(at, "POST", JSON.stringify(body)), value = await out.json();
      if (out.status !== 200) throw new Error(value.reason);
      return value;
    },
    fetch: async (url, init) => {
      const at = new URL(String(url), "http://localhost").pathname;
      real.asked.push(at);
      if (real.down) throw new TypeError("Failed to fetch");
      return at.startsWith("/library/") ? ask(at, init?.method ?? "GET", String(init?.body ?? "")) : new Response(JSON.stringify({ data: [] }), { status: 200 });
    },
    close: () => { (closeLibraries as () => void)(); try { rmSync(dir, { recursive: true, force: true }); } catch { /* Windows keeps an open file */ } },
  };
  return real;
}

const DIR = "2026-11/fruit";
export const drawing = (n: number): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M${n} ${n}h9v9H${n}z" fill="#123456"/></svg>`;

/** One approved icon as an approval saves it, with its pair document. `folder`: the label. */
export function savedIcon(id: string, over: { version?: number; n?: number; folder?: string } = {}): Record<string, unknown> {
  const { version = 1, n = version, folder = "Q:\\work\\one" } = over, svg = drawing(n), svgPath = `${DIR}/${id}_0B_v${version}.svg`, fingerprint = `${svg.length}:${n}`;
  const versions = Array.from({ length: version }, (_, i) => ({ version: i + 1, status: "generated", review: "approved", svgPath: `${DIR}/${id}_0B_v${i + 1}.svg` }));
  return {
    id, name: `${id}_0B`, label: `Icon ${id}`, style: "base", category: "fruit", svg, fingerprint, version, title: `Title ${id}`, description: "", tags: ["fruit"],
    pair: { v: 2, pair: { id, base: id, suffix: "_0B", dir: DIR }, ai: { relPath: `${DIR}/${id}_0B.png`, name: `${id}_0B.png`, fingerprint: "1:1" }, decision: "approved", review: "approved", preferred: version, imageVersions: [], imagePreferred: null, versions },
    exportRecord: null, index: null, usage: [], sourceRoot: "one", folder, sourcePath: svgPath, approvedAt: "2026-12-01T00:00:00.000Z",
    asset: { id, base: id, suffix: "_0B", label: `Icon ${id}`, category: "fruit", tags: ["fruit"], svgPath, svgName: `${id}_0B_v${version}.svg`, version, fingerprint, metaPath: `${DIR}/${id}_0B.svg.json`, approved: true },
  };
}
