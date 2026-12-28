// @vitest-environment happy-dom
// scan_words_database.test.ts — on 🗄 Database no text speaks of a folder that is read (2026-12-28,
// docs/current/sor/database-without-folders.md): the top bar said "Scanning export/ folders…" while the database was read.
import { describe, expect, it } from "vitest";
import { SCAN_IDLE } from "../src/lib/scanseq";
import { createPackageRoot } from "../src/library/packageroot";
import { scanStockUpload } from "../src/stockupload/scan";
import { scanUpload } from "../src/upload/scan";
import { FakeDir } from "./helpers/fakefs";

const refs = () => ({ seq: { ...SCAN_IDLE }, scanKey: { current: null } });
const io = { files: async () => null, texts: async () => null } as unknown as Parameters<typeof createPackageRoot>[1];
/** What the two upload tabs say while they read `root`, and when it fails. */
async function words(root: Parameters<typeof scanUpload>[1], fails = false): Promise<string[]> {
  const said: string[] = [], hear = (s: string | null) => { if (s !== null) said.push(s); };
  const both = { setRootName: () => undefined, setDiscovery: () => { if (fails) throw new Error("x"); }, setBusy: hear, say: hear };
  await scanUpload(refs(), root, { ...both, setRows: () => undefined });
  await scanStockUpload(refs(), root, both);
  return said;
}

describe("what the upload tabs say while they read", () => {
  it("🗄 Database: the database is named, no folder", async () => {
    expect(await words(createPackageRoot([], io))).toEqual(["Reading the library database…", "Reading the library database…"]);
    const failed = await words(createPackageRoot([], io), true);
    expect(failed.filter((s) => /could not be read — ↻ Read again/.test(s))).toHaveLength(2);
    expect(failed.join()).not.toMatch(/folder/);
  });

  it("📁 Folders: as before", async () => {
    expect(await words(new FakeDir("work"))).toEqual(["Scanning approved SVGs…", "Scanning export/ folders…"]);
    expect(await words(new FakeDir("work"), true)).toContain("Rescan failed — the folder may be unreadable");
  });
});
