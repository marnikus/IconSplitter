// @vitest-environment node
// The user's run of 2026-12-24 ("“.eps” could not be ticked"): the small pictures of the files come
// a moment after their names, and of one name Windows sometimes reads only the end. The whole run,
// on painted pages, for every moment the pictures can come and for a bad name at any place.

import { describe, expect, it } from "vitest";
import { runShutterSubmit } from "../tools/bridge/shutterweb/flow.mjs";
import { sightPage } from "../tools/bridge/shutterweb/sight.mjs";
import type { Picture } from "../tools/bridge/webdriver/eyes.mjs";
import { FAST } from "./fixtures/shutterweb/localpage";
import { bar, card, form, FRAME, painted, type Rect, type Text } from "./fixtures/shutterweb/painted";

const FILES = ["0001-Simple_...wl_holds.eps", "0001-steamin...up_03_v1.eps", "0001-Simple_...wildlife.eps", "0001-Success...tion_and.eps", "0001-two-whe...ks_02_v1.eps"];
const X = [90, 410, 730, 1050, 1370], Y = 440;
interface Trouble { late: number[]; bad: number; badAt: number; barFrom?: number }

/** The page as a person's browser shows it: `late` = so many looks after each load the pictures are still white. */
function standIn({ late, bad, badAt, barFrom = 1 }: Trouble) {
  const s = { here: [0, 1, 2, 3, 4], picked: new Set<number>(), white: late[0], loads: 0, done: [] as string[], sent: [] as number[] };
  const parts = (size: number) => {
    const n = s.picked.size, several = n > 1;
    const cards = s.here.map((k, i) => {
      const one = card(X[i], Y, k === bad && size === badAt ? ".eps" : FILES[k], { picked: s.picked.has(k), attention: false, shade: 30 * k + 20 });
      return s.white > 0 ? { ...one, rects: [...one.rects, [X[i] - 8, Y - 169, 308, 165, [255, 255, 255]] as Rect] } : one;
    });
    const title: Text[] = [[1739, 230, 240, 19, several ? "Multiple items selected" : "Somebody_elses_file.eps"]];
    return [...cards, ...(n >= barFrom ? [bar(n, s.here.length, n === s.here.length ? "Deselect page" : "Select page")] : []), ...(n > 0 ? [form({ title, category: "Objects", counter: "9/50 Keywords", several })] : [])];
  };
  const eyes = { stop: () => null, look: async (_cut?: number | null, size = 2): Promise<Picture> => {
    const all = parts(size);
    if (s.white > 0) s.white -= 1;
    return painted(all.flatMap((p) => p.rects), [...FRAME(s.here.length), ...all.flatMap((p) => p.texts)]);
  } };
  const click = async ({ x, y }: { x: number; y: number }, how: { ctrl?: boolean } = {}) => {
    if (y < 131) { s.done.push("Select page"); s.picked = new Set(s.here); return; }
    if (y > 1192) { s.done.push("Submit"); s.sent.push(...s.picked); s.here = s.here.filter((k) => !s.picked.has(k)); s.picked.clear(); return; }
    const k = s.here[X.findIndex((left) => x >= left - 10 && x < left + 302)];
    s.done.push(`tick ${k + 1}`);
    if (!how.ctrl && x > X[k] + 42) s.picked = new Set([k]); else if (!s.picked.delete(k)) s.picked.add(k);
  };
  const go = async () => { s.loads += 1; s.white = late[Math.min(s.loads, late.length) - 1]; s.picked.clear(); };
  const nothing = async () => undefined, no = async () => false;
  const page = sightPage({ eyes, hands: { click, away: nothing, up: nothing, press: nothing, write: nothing }, stage: { fit: no, grow: no, normal: no }, address: async () => "http://127.0.0.1:1/portfolio/not_submitted/photo", go, lookMs: 0, blindMs: 2_000 }, [], "http://127.0.0.1:1");
  return { page, s };
}
const run = (page: ReturnType<typeof standIn>["page"]) => runShutterSubmit(page, { category: "Objects", files: [] }, { ...FAST, againMs: 60, barMs: 60, fieldMs: 120 });

describe("pictures that come late, and a name of which only “.eps” was read", () => {
  const moments = [0, 1, 2, 3, 4, 5].flatMap((a) => [0, 1, 2, 3, 4, 5, 6, 7].map((b) => [a, b]));

  it.each([[0, 2], [1, 1.6], [4, 1.6], [4, 2]])("sends all five with one press whenever they come (file %i, read badly at size %f)", async (bad, badAt) => {
    for (const late of moments) {
      const { page, s } = standIn({ late, bad, badAt });
      expect([late, await run(page)]).toMatchObject([late, { ok: true, submitted: 5, submits: 1, stuck: [], inNew: 0 }]);
      expect([late, s.sent.length, s.done]).toEqual([late, 5, ["tick 1", "Select page", "Submit"]]);
    }
  }, 60_000);

  it("ticks a second file where the button shows only then", async () => {
    const { page, s } = standIn({ late: [1, 3], bad: 1, badAt: 1.6, barFrom: 2 });
    expect(await run(page)).toMatchObject({ ok: true, submitted: 5 });
    expect(s.done).toEqual(["tick 1", "tick 2", "Select page", "Submit"]);
  });
});
