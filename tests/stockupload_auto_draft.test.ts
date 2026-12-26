// What is typed in the window ⏱ Auto upload, per stock: which folder and factory it
// means, what is wrong with it, and what Save makes of it.

import { describe, expect, it } from "vitest";
import { draftOf, factoryOf, savedDoc, settingsOf, type AutoDraft } from "../src/stockupload/autodraft";
import { AUTO_OFF, DEFAULT_AUTO, turnedOn, type AutoDoc, type AutoStockId } from "../src/stockupload/automodel";
import type { UploadFactory } from "../src/stockupload/factorymodel";

const NOW = 1_800_000_000_000, HOUR = 3_600_000;
const factory = (id: string, stockId: string): UploadFactory => ({ id, stockId, name: id, updatedAt: "", lines: [] });
const F = [factory("a", "shutterstock"), factory("b", "shutterstock")];
const off = (stock: AutoStockId, patch: Partial<AutoDoc["settings"]> = {}): AutoDoc => ({ stock, settings: { ...DEFAULT_AUTO, ...patch }, state: AUTO_OFF });
const on = (stock: AutoStockId, patch: Partial<AutoDoc["settings"]> = {}): AutoDoc => ({ ...off(stock, patch), state: { ...turnedOn(NOW - HOUR), nextAt: NOW + HOUR } });

describe("the folder", () => {
  it("is the open one when Shutterstock is turned on, and stays its own while it is on", () => {
    expect(draftOf(off("shutterstock", { folder: "old" }), "hand-made").folder).toBe("hand-made");
    expect(draftOf(off("shutterstock", { folder: "old" }), "").folder).toBe("old");
    expect(draftOf(on("shutterstock", { folder: "hand-made" }), "other").folder).toBe("hand-made");
  });

  it("is the same for 123RF: it takes hand-made vectors only, so no other folder is ever sent to it", () => {
    expect(draftOf(off("123rf"), "hand-made").folder).toBe("hand-made");
    expect(settingsOf("123rf", { ...draftOf(off("123rf"), ""), on: true }, F)).toBe("Open the folder with the icons for 123RF first.");
  });

  it("is no matter for Adobe Stock: whatever is listed goes, as before", () => {
    expect(draftOf(off("adobe-stock"), "any").folder).toBe("");
    expect(settingsOf("adobe-stock", { ...draftOf(off("adobe-stock"), "any"), on: true }, F)).toMatchObject({ folder: "", factoryId: "a" });
  });
});

describe("the factory", () => {
  it("is the first one until one is chosen, and never another one in place of a removed one", () => {
    const draft = draftOf(off("shutterstock"), "x");
    expect([factoryOf(draft, F), factoryOf({ ...draft, factoryId: "b" }, F), factoryOf({ ...draft, factoryId: "gone" }, F)]).toEqual(["a", "b", ""]);
    expect(settingsOf("shutterstock", { ...draft, factoryId: "gone" }, F)).toMatch(/is gone/);
  });
});

describe("what is wrong", () => {
  const draft = draftOf(off("shutterstock"), "hand-made");
  it.each<[string, Partial<AutoDraft>, RegExp]>([
    ["no folder", { folder: "" }, /Open the folder with the icons for Shutterstock/], ["no hours", { every: "" }, /Shutterstock: write the hours/],
    ["no wait", { wait: "x" }, /hours/], ["no number of files", { below: "0" }, /how many files/], ["too many times", { times: "99" }, /how many times/],
  ])("says it: %s", (_what, patch, words) => {
    expect(settingsOf("shutterstock", { ...draft, ...patch }, F)).toMatch(words);
  });
  it("says that a factory is missing", () => {
    expect(settingsOf("shutterstock", draft, [])).toBe("Make a factory for Shutterstock first (🏭 Factory).");
  });
});

describe("Save", () => {
  const save = (doc: AutoDoc, patch: Partial<AutoDraft>) => { const draft = { ...draftOf(doc, "hand-made"), ...patch }; return savedDoc(doc, draft, settingsOf(doc.stock, draft, F), NOW); };

  it("turns on, turns off, and leaves the clock of a stock alone whose settings are the same", () => {
    expect(save(off("shutterstock"), { on: true })).toMatchObject({ settings: { folder: "hand-made", factoryId: "a" }, state: { since: NOW, step: "check", nextAt: NOW } });
    expect(save(on("shutterstock", { folder: "hand-made", factoryId: "a" }), { on: false }).state).toMatchObject({ since: 0, last: { text: "Turned off", err: false } });
    const running = on("adobe-stock", { factoryId: "a" });
    expect(save(running, {})).toEqual(running);
    expect(save(running, { every: "4" }).state.nextAt).toBe(NOW + 4 * HOUR);
  });

  it("keeps the old settings of a stock that is off and only half filled in", () => {
    expect(save(off("shutterstock", { below: 70 }), { below: "" })).toEqual(off("shutterstock", { below: 70 }));
  });
});
