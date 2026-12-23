// What the app tells the robot about each file: Shutterstock has one text and up to 50
// keywords, and knows our icons by file name only.

import { describe, expect, it } from "vitest";
import { SHUTTER_CATEGORIES, SHUTTER_DEFAULT, shutterFilesOf } from "../src/lib/stockupload/shutterstock";
import type { ExportedItem } from "../src/lib/stockupload/types";

const TITLE = "Red apple on a white table";
const file = (fileName: string) => ({ relPath: fileName, fileName, bytes: 1, mtime: 0, ext: "eps" as const });
function item(id: string, meta: Record<string, unknown> | null = {}, names: { eps?: string; raster?: string } = { eps: `${id}.eps` }): ExportedItem {
  return {
    id, stem: id, exportDir: "", recordPath: "", missingRecorded: [],
    record: { metadata: meta === null ? null : { state: "accepted", title: TITLE, description: "A flat icon of an apple.", tags: ["apple", " fruit ", ""], ...meta } },
    files: { eps: names.eps ? file(names.eps) : null, raster: names.raster ? file(names.raster) : null, svg: null, zip: null },
  } as unknown as ExportedItem;
}

describe("shutterFilesOf", () => {
  it("sends the title as Shutterstock's text, for the EPS and the JPG", () => {
    const texts = { description: TITLE, keywords: ["apple", "fruit"] };
    expect(shutterFilesOf([item("apple", {}, { eps: "apple.eps", raster: "apple.jpg" })], false)).toEqual([{ name: "apple.eps", ...texts }, { name: "apple.jpg", ...texts }]);
  });

  it("puts the description behind it when that is chosen, or the title has under five words", () => {
    expect(shutterFilesOf([item("a")], true)[0].description).toBe(`${TITLE}. A flat icon of an apple.`);
    expect(shutterFilesOf([item("a", { title: "Red apple" })], false)[0].description).toBe("Red apple. A flat icon of an apple.");
  });

  it("cuts at Shutterstock's 1024 letters, between words", () => {
    const { description } = shutterFilesOf([item("a", { description: "word ".repeat(400) })], true)[0];
    expect(description.length).toBeLessThanOrEqual(1024);
    expect(description).toMatch(/word$/);
  });

  it("leaves out icons without accepted metadata", () => {
    expect(shutterFilesOf([item("a", null), item("b", { state: "draft" }), item("c", { tags: [] })], false)).toEqual([]);
  });

  it("leaves out a name two icons share with different texts, and keeps it when they say the same", () => {
    const twice = (title: string) => [item("one", {}, { eps: "Star.eps" }), item("two", { title }, { eps: "star.eps" })];
    expect(shutterFilesOf(twice("Another thing with five words"), false)).toEqual([]);
    expect(shutterFilesOf(twice(TITLE), false)).toHaveLength(1);
    expect(shutterFilesOf([...twice("Another thing with five words"), item("three", {}, { eps: "star.eps" })], false)).toEqual([]);
  });

  it("knows Shutterstock's 26 categories", () => {
    expect(new Set(SHUTTER_CATEGORIES).size).toBe(26);
    expect(SHUTTER_CATEGORIES).toContain(SHUTTER_DEFAULT);
  });
});
