// @vitest-environment node
// state_no_browser_storage.test.ts — nothing the app saves may go past the one place that puts it into the database
// (2026-12-24, docs/current/sor/state-database.md; user: "nothing in the browser"). A new store that calls the
// browser's storage itself would be lost with the browser again — this test names it.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(__dirname, "../src");
/** Who may, and what for. */
const ALLOWED: Record<string, string> = {
  "state/safestorage.ts": "the one place: the browser's storage when there is no database",
  "state/dbattach.ts": "the database's address",
  "state/dbmove.ts": "takes what an older version left in the browser",
  "state/unsent.ts": "changes on their way to the database",
  "library/docsync.ts": "takes away the upload records it joined",
  "batch/store.ts": "IndexedDB: folder permissions (only a browser can keep them) and passwords / API keys (RULE 20)",
  "svgBuilder/indexer/modelcache.ts": "downloaded program files of the icon search",
  "ui/rebuildwatch.tsx": "sessionStorage: one note from the page that reloads itself to the next",
};
const USE = /\b(localStorage|sessionStorage|indexedDB)\b/;
/** The code without its comments: a comment may say what used to be. */
const codeOf = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

describe("browser storage", () => {
  const files = readdirSync(SRC, { recursive: true }).map((f) => String(f).replace(/\\/g, "/")).filter((f) => /\.tsx?$/.test(f) && !f.startsWith("vendor/"));
  const users = files.filter((f) => USE.test(codeOf(readFileSync(path.join(SRC, f), "utf8"))));
  it("is used by nobody but the few that have to", () => {
    expect(users.filter((f) => ALLOWED[f] === undefined)).toEqual([]);
  });
  it("…and the folder store uses the browser's own database only, not its settings", () => {
    expect(codeOf(readFileSync(path.join(SRC, "batch/store.ts"), "utf8"))).not.toMatch(/localStorage|sessionStorage/);
  });
  it("the list of exceptions holds no leftovers", () => {
    expect(Object.keys(ALLOWED).filter((f) => !users.includes(f))).toEqual([]);
  });
});
