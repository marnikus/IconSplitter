// @vitest-environment happy-dom
// upload_text_fonts.test.ts — words become shapes with the fonts of this computer (textoutline.ts). Chrome gives the list
// to a page in front only ("Page needs to be visible"), and first after the user allowed it. Seen live on 2026-12-27: the
// app had reloaded behind another window, was refused once, and from then on took every font for missing: 342 sheets could
// not be made, and no other export with words could until the next reload.
import opentype from "opentype.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><text font-family="\'DM Sans\', Inter, sans-serif" font-weight="700">A</text></svg>';
const RUN = { value: "A", family: "'DM Sans', Inter, sans-serif", weight: 700, size: 10, letterSpacing: 0 } as never;

function interFont(): { family: string; style: string; blob: () => Promise<Blob> } {
  const box = (w: number) => { const p = new opentype.Path(); p.moveTo(0, 0); p.lineTo(w, 0); p.lineTo(w, 700); p.close(); return p; };
  const glyphs = [new opentype.Glyph({ name: ".notdef", advanceWidth: 500, path: box(400) }), new opentype.Glyph({ name: "A", unicode: 65, advanceWidth: 600, path: box(500) })];
  const bytes = new opentype.Font({ familyName: "Inter", styleName: "Bold", unitsPerEm: 1000, ascender: 800, descender: -200, glyphs }).toArrayBuffer();
  return { family: "Inter", style: "Bold", blob: async () => ({ arrayBuffer: async () => bytes }) as unknown as Blob }; // happy-dom's Blob writes the buffer out as words
}

let front = false, asked = 0;
type Fonts = typeof import("../src/lib/upload/textoutline");
let fonts: Fonts;
beforeEach(async () => {
  front = false; asked = 0;
  vi.stubGlobal("queryLocalFonts", async () => { asked += 1; if (!front) throw new DOMException("Page needs to be visible.", "SecurityError"); return [interFont()]; });
  vi.resetModules();
  fonts = await import("../src/lib/upload/textoutline");
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("the fonts of this computer", () => {
  it("a page that was refused while it was behind has them when it is in front", async () => {
    await fonts.warmTextFonts(SVG);
    expect(fonts.browserTextOutliner()!(RUN)).toBeNull();
    front = true;
    await fonts.warmTextFonts(SVG);
    expect(fonts.browserTextOutliner()!(RUN)?.d).toMatch(/^M/);
  });

  it("says whether they can be read now; a list once given stays, also behind", async () => {
    expect(await fonts.textFontsReady()).toBe(false);
    front = true;
    expect(await fonts.textFontsReady()).toBe(true);
    front = false;
    expect(await fonts.textFontsReady()).toBe(true);
    await fonts.warmTextFonts(SVG);
    expect(fonts.browserTextOutliner()!(RUN)).not.toBeNull();
    expect(asked).toBe(2);
  });

  it("a browser without them has nothing to wait for", async () => {
    vi.stubGlobal("queryLocalFonts", undefined);
    expect(await fonts.textFontsReady()).toBe(true);
  });
});
