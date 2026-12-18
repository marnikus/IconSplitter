// @vitest-environment node
// bridge_library_documents.test.ts — the app's own records in the library
// database (2026-12-18, docs/current/sor/library-db-packages.md; user: "upload
// history and site statuses in the database — yes"). A document is one of the
// app's stores kept whole under its key (the upload history, the per-site
// statuses). Like every write it is journaled and can be reverted.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { openLibrary } from "../tools/bridge/library/db.mjs";

const made: string[] = [];
const open: Array<{ close: () => void }> = [];
afterEach(() => {
  for (const lib of open.splice(0)) lib.close();
  for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
});
async function lib() {
  const d = mkdtempSync(path.join(tmpdir(), "documents-"));
  made.push(d);
  const got = await openLibrary(path.join(d, "library.sqlite"));
  if (!got.ok) throw new Error(got.reason);
  open.push(got.lib);
  return got.lib;
}
const KEY = "iconSplitter.stockUpload.batches.v1";

describe("documents in the library database", () => {
  it("keeps a document's text under its key and answers the keys asked for", async () => {
    const l = await lib();
    expect(l.putDocuments([{ key: KEY, text: '{"v":1,"batches":[]}' }])).toBe(1);
    expect(l.getDocuments([KEY, "iconSplitter.unknown.v1"])).toEqual({ [KEY]: '{"v":1,"batches":[]}' });
    l.putDocuments([{ key: KEY, text: '{"v":1,"batches":[1]}' }]);
    expect(l.getDocuments([KEY])[KEY]).toBe('{"v":1,"batches":[1]}');
  });

  it("refuses a key that is not one of the app's stores, and a text that is not JSON", async () => {
    const l = await lib();
    expect(() => l.putDocuments([{ key: "passwords", text: "{}" }])).toThrow(/key/);
    expect(() => l.putDocuments([{ key: KEY, text: "not json" }])).toThrow(/JSON/);
    expect(l.getDocuments([KEY])).toEqual({});
  });

  it("a change is journaled and can be reverted", async () => {
    const l = await lib();
    l.putDocuments([{ key: KEY, text: '{"n":1}' }]);
    l.putDocuments([{ key: KEY, text: '{"n":2}' }]);
    const [last] = l.listChanges();
    expect(last).toMatchObject({ kind: "document", id: KEY, op: "changed" });
    l.revertChange(last.seq);
    expect(l.getDocuments([KEY])[KEY]).toBe('{"n":1}');
  });
});
