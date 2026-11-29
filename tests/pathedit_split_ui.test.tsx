// pathedit_split_ui.test.tsx — Split, Combine and Group in the edit mode's top
// bar (2026-11-29): each says what it did, or why it did nothing, and Finish
// writes the split-off line as its own element.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SvgPathEditor from "../src/svg/pathedit/SvgPathEditor";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let ui: Root;
beforeEach(() => { host = document.createElement("div"); document.body.append(host); ui = createRoot(host); });
afterEach(() => { act(() => ui.unmount()); host.remove(); });

// ONE shape holding two lines: it opens selected, so both lines' points are live
const SRC = '<svg viewBox="0 0 24 24" fill="none" stroke="#000"><path d="M2 2L12 2M2 8L12 8"/></svg>';
const q = (id: string) => host.querySelector(`[data-testid="e-${id}"]`) as HTMLButtonElement;
const press = (id: string) => act(async () => { q(id).click(); });
const note = () => q("shapes-note")?.textContent ?? "";

describe("Split, Combine and Group buttons", () => {
  it("Split takes the one shape apart, Finish writes two elements, Combine puts them back", async () => {
    const onFinish = vi.fn();
    await act(async () => { ui.render(<SvgPathEditor source={SRC} box={{ width: 200, height: 200 }} testid="e" label="icon" onFinish={onFinish} onCancel={vi.fn()} />); });
    expect(q("split").disabled).toBe(false);
    expect(note()).toBe("");
    await press("split");
    expect(note()).toBe("Split into separate objects");
    await press("finish");
    expect(onFinish).toHaveBeenCalledWith('<svg viewBox="0 0 24 24" fill="none" stroke="#000"><path d="M2 2L12 2"/><path d="M2 8L12 8"/></svg>');
    await press("split");
    expect(note()).toBe("Nothing to split — pick a line or piece of a bigger object");
    await press("group");
    expect(note()).toBe("Grouped");
    await press("ungroup");
    expect(note()).toBe("Ungrouped");
    await press("combine");
    expect(note()).toBe("Combined into one object");
    await press("combine");
    expect(note()).toBe("Nothing to combine — pick two or more objects");
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "g", ctrlKey: true, bubbles: true, cancelable: true })); });
    expect(note()).toBe("Nothing to group — pick two or more shapes or lines");
  });
});
