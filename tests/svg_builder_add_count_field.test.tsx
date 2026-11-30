// @vitest-environment happy-dom
// svg_builder_add_count_field.test.tsx — the count beside ＋ Artboard (2026-11-30)
// lets the user type freely: clearing the field to type another number never
// snaps back to 1, only whole numbers 1–50 are kept, and leaving the field shows
// the kept number again. Every ＋ Artboard button names the count when it is > 1.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import AddCountField, { addArtboardLabel } from "../src/svgBuilder/SvgBuilderAddCount";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

function mount(value: number): number[] {
  const kept: number[] = [];
  act(() => root.render(<AddCountField value={value} onCommit={(n) => kept.push(n)} />));
  return kept;
}

const field = () => host.querySelector<HTMLInputElement>("[data-testid=builder-artboard-count]")!;

function type(text: string): void {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => { set.call(field(), text); field().dispatchEvent(new Event("input", { bubbles: true })); });
}

describe("the count field", () => {
  it("clearing it to type another number keeps the text and commits only the number", () => {
    const kept = mount(1);
    type("");
    expect(field().value).toBe("");
    type("5");
    expect(field().value).toBe("5");
    expect(kept).toEqual([5]);
  });

  it("out of range or not whole is not kept; leaving the field shows the kept number", () => {
    const kept = mount(4);
    type("99");
    type("0");
    expect(kept).toEqual([]);
    act(() => { field().dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
    expect(field().value).toBe("4");
  });
});

describe("the button words", () => {
  it("name the count when it is more than one", () => {
    expect(addArtboardLabel(1, "Artboard")).toBe("＋ Artboard");
    expect(addArtboardLabel(6, "Artboard")).toBe("＋ 6 Artboards");
    expect(addArtboardLabel(3, "Add artboard")).toBe("＋ Add 3 artboards");
  });
});
