// variant_grid_popover.test.tsx — the variant grid's hover popover (2026-12-03,
// user: "line between preview and hover preview is unnecessary — remove it";
// "as the user scrolls down the preview does not close but starts stacking and
// does not close by itself after hover out"). Scrolling moves the grid away
// from a still pointer, so no mouseleave comes: the popover must close on any
// scroll and when the pointer moves outside its grid, and only ONE popover is
// ever open — hovering another row's grid closes the first.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import VariantGrid, { type Variant } from "../src/svg/VariantGrid";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const variants: Variant[] = [
  { key: "orig", label: "original", path: "a.png", version: null },
  { key: "1", label: "v1", path: "a_v1.png", version: 1 },
  { key: "2", label: "v2", path: "a_v2.png", version: 2 },
];

let host: HTMLDivElement;
let root: Root;

function Two({ show = true }: { show?: boolean }) {
  const rootRef = { current: null };
  const common = { rootRef, variants, selected: "orig", box: { width: 200, height: 200 }, onPick: () => {}, onDims: () => {} };
  return (
    <div>
      {show && <VariantGrid id="A" {...common} />}
      <VariantGrid id="B" {...common} />
    </div>
  );
}

const popovers = () => document.body.querySelectorAll(".variant-popover");
const tile = (grid: string, key: string) => host.querySelector(`[data-testid=svg-ai-chip-${grid}-${key}]`)!;
const over = async (el: Element) => { await act(async () => { el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); }); };
const fire = async (target: EventTarget, ev: Event) => { await act(async () => { target.dispatchEvent(ev); }); };

beforeEach(async () => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(<Two />); });
});

afterEach(async () => {
  await act(async () => { root.unmount(); });
  host.remove();
});

describe("the variant grid's hover popover", () => {
  it("opens with no line between the tile and the popover", async () => {
    await over(tile("A", "1"));
    expect(popovers()).toHaveLength(1);
    expect(document.body.querySelector(".variant-popover-line, svg line")).toBeNull();
  });

  it("only one popover is ever open: hovering another grid closes the first even with no mouseleave", async () => {
    await over(tile("A", "1"));
    await over(tile("B", "2"));
    expect(popovers()).toHaveLength(1);
    expect(document.body.querySelector("[data-testid=svg-ai-popover-B]")).not.toBeNull();
  });

  it("any scroll closes it — the list moving under a still pointer sends no mouseleave", async () => {
    await over(tile("A", "1"));
    const list = document.createElement("div");
    host.appendChild(list);
    await fire(list, new Event("scroll")); // a scrolling list (scroll does not bubble; caught in capture)
    expect(popovers()).toHaveLength(0);
    await over(tile("A", "2"));
    await fire(window, new Event("scroll"));
    expect(popovers()).toHaveLength(0);
  });

  it("the pointer moving outside the grid closes it; moving inside keeps it", async () => {
    await over(tile("A", "1"));
    await fire(tile("A", "2"), new MouseEvent("mousemove", { bubbles: true }));
    expect(popovers()).toHaveLength(1);
    await fire(document.body, new MouseEvent("mousemove", { bubbles: true }));
    expect(popovers()).toHaveLength(0);
  });

  it("a grid that goes away while hovered takes its popover with it", async () => {
    await over(tile("A", "1"));
    await act(async () => { root.render(<Two show={false} />); });
    expect(popovers()).toHaveLength(0);
  });
});
