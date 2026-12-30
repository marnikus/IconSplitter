// @vitest-environment happy-dom
// Auto upload on 🗄 Database (2026-12-30, docs/current/sor/library-db-groups.md): there is no folder to choose or to wait for,
// and one that was set up on 📁 Folders works from the database once it is saved there.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setLibraryMode } from "../src/state/librarymode";
import { draftOf } from "../src/stockupload/autodraft";
import { AUTO_OFF, DEFAULT_AUTO, turnedOn, type AutoDoc, type AutoStockId } from "../src/stockupload/automodel";
import { autoLine } from "../src/stockupload/autowords";

const NOW = 1_800_000_000_000;
const doc = (stock: AutoStockId, folder: string, on: boolean): AutoDoc => ({ stock, settings: { ...DEFAULT_AUTO, folder }, state: on ? turnedOn(NOW) : AUTO_OFF });
const waits = (folder: string): string => { const { what, then } = autoLine(doc("shutterstock", folder, true), null, NOW, "folder"); return `${what} | ${then}`; };

describe("Auto upload", () => {
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { localStorage.clear(); });

  it("🗄 Database: works from the database, whatever it was set up with", () => {
    setLibraryMode("database");
    expect(draftOf(doc("shutterstock", "old", false), "").folder).toBe("Library database");
    expect(draftOf(doc("123rf", "hand-made", true), "Library database").folder).toBe("Library database");
    expect(draftOf(doc("adobe-stock", "", false), "Library database").folder).toBe("");
    expect(waits("Library database")).toBe("Waits until the database is read | it goes on by itself");
    expect(waits("hand-made")).toMatch(/turned on on 📁 Folders \| .*press Save, then it works from the database/);
  });

  it("📁 Folders: waits for its own folder, or for the database", () => {
    expect(waits("Library database")).toBe("Waits for 🗄 Database | it goes on when you switch back to it");
    expect(waits("hand-made")).toBe("Waits for the folder “hand-made” | it goes on when that folder is open in the Upload tab");
    expect(draftOf(doc("123rf", "hand-made", true), "other").folder).toBe("hand-made");
  });
});
