// svg_polished_status.test.tsx — the mark "Polished from AI — re-review" in Generate SVG (2026-12-25, user: "add badge
// polished from AI - rereview"): an SVG an AI has cleaned up and a person has to look at again. A review status like the
// others (docs/current/sor/svg-regen-statuses.md): badge, row and bulk button, filter, count, Undo; not approved.
import { COURT, FOG, click, installSvgPanelHooks, makeRoot, mount, q, text } from "./helpers/svgpanel";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parsePairMeta, serializePairMeta, withReview } from "../src/lib/pairmeta";
import { tallyReviews } from "../src/lib/svgfile";
import { applySvgFilters, type SvgListRow } from "../src/lib/svglist";
import { isReview, REVIEW_LABEL, REVIEW_STATUSES } from "../src/lib/svgmodel";
import type { FakeDir, FakeFile } from "./helpers/fakefs";
import { pairFile } from "./helpers/pairfile";
import { waitUntil } from "./helpers/quiet";

installSvgPanelHooks();
const MARK = "ai-polished", LABEL = "Polished from AI — re-review";
const badge = (id = FOG) => q(`[data-testid="svg-review-${id}"] .svg-badge`);
const onDisk = (root: FakeDir) => {
  const read = parsePairMeta(((root.children.get("architecture") as FakeDir).children.get("fog_AI.svg.json") as FakeFile).text);
  return read.ok ? read.meta.review : "damaged";
};

describe("the status", () => {
  it("is one of the item's statuses and stays in the pair file", () => {
    expect(REVIEW_STATUSES).toContain(MARK);
    expect(isReview(MARK) && REVIEW_LABEL[MARK]).toBe(LABEL);
    const read = parsePairMeta(serializePairMeta(withReview(pairFile("a", "a_AI.png"), MARK)));
    expect(read.ok && read.meta.review).toBe(MARK);
  });
  it("is counted, filtered and found by its words", () => {
    expect(tallyReviews([{ review: MARK }, { review: "approved" }] as never)[MARK]).toBe(1);
    const row = (id: string, review: SvgListRow["review"]) => ({ id, name: id, relPath: id, generation: "generated", review, generatedAt: null, cost: null }) as unknown as SvgListRow;
    const rows = [row("x", MARK), row("y", "needs-review"), row("z", "approved")];
    expect(applySvgFilters(rows, { generation: "all", review: MARK, search: "" }).map((r) => r.id)).toEqual(["x"]);
    expect(applySvgFilters(rows, { generation: "all", review: "all", search: "polished" }).map((r) => r.id)).toEqual(["x"]);
  });
  it("has its own colour on the badge, the row's edge and the small preview", () => {
    const css = readFileSync("src/index.css", "utf8");
    expect(css).toContain(`.svg-badge.${MARK}`);
    expect(css).toContain(`.svg-row.${MARK}::after`);
    expect(readFileSync("src/ui/sheet/previewSheet.css", "utf8")).toContain(`[data-review="${MARK}"]`);
  });
});

describe("in Generate SVG", () => {
  it("one click on a row marks it, the row stays open, Undo takes it back, ✓ settles it", async () => {
    const root = await makeRoot();
    await mount(root);
    await click(q(`[data-testid="svg-approve-${FOG}"]`)!);
    await waitUntil(() => badge()?.textContent === "Approved", "approved");
    await click(q(`[data-testid="svg-${MARK}-${FOG}"]`)!);
    await waitUntil(() => badge()?.textContent === LABEL, "the badge says it");
    expect(badge()!.classList.contains(MARK)).toBe(true);
    expect(onDisk(root)).toBe(MARK);
    await click(q("[data-testid=hist-undo]")!);
    await waitUntil(() => badge()?.textContent === "Approved" && onDisk(root) === "approved", "undone");
    await click(q("[data-testid=hist-redo]")!);
    await waitUntil(() => onDisk(root) === MARK, "redone");
    await click(q(`[data-testid="svg-approve-${FOG}"]`)!);
    await waitUntil(() => onDisk(root) === "approved", "reviewed again");
  });
  it("marks the selection; a row without an SVG cannot be marked", async () => {
    const root = await makeRoot();
    await mount(root);
    const bulk = () => q(`[data-testid=svg-${MARK}-selected]`) as HTMLButtonElement;
    expect(bulk().disabled).toBe(true);
    expect((q(`[data-testid="svg-${MARK}-${COURT}"]`) as HTMLButtonElement).disabled).toBe(true); // court has no SVG yet
    await click(q(`[data-testid=svg-check-${FOG}]`)!); await click(q(`[data-testid=svg-check-${COURT}]`)!);
    expect(bulk().disabled).toBe(false);
    await click(bulk());
    await waitUntil(() => onDisk(root) === MARK, "marked");
    expect(text(`[data-testid="svg-review-${COURT}"]`)).not.toContain(LABEL);
  });
});
