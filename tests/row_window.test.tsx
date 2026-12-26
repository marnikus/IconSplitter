// row_window.test.tsx — rows far from the screen cost nothing (2026-12-26, src/ui/rowwindow.ts; docs/current/sor/lazy-previews.md).
// User: "the freezing of page by rerendering is real". 2,952 rows of ~78 elements each were laid out at once: 3.4 s in one piece.
// A row is a frame with its checkbox until it comes near; a filled row that is far again is skipped by the browser.
import { act, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LazyPreview, { withRowIndexes } from "../src/ui/LazyPreview";
import { useRowShown } from "../src/ui/rowwindow";
import { setLazyPreviews } from "../src/ui/lazypreviews";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class FakeObserver {
  static all: FakeObserver[] = [];
  watched = new Set<Element>();
  constructor(public cb: IntersectionObserverCallback, public options: IntersectionObserverInit = {}) { FakeObserver.all.push(this); }
  observe(el: Element) { this.watched.add(el); }
  unobserve(el: Element) { this.watched.delete(el); }
  disconnect() { this.watched.clear(); }
}
/** The browser's answer about one row: near or far, and how tall it is now (0: its tab is hidden). */
const report = (el: Element, near: boolean, height = 424) => act(async () => {
  const entry = { target: el, isIntersecting: near, boundingClientRect: { height } } as unknown as IntersectionObserverEntry;
  for (const o of FakeObserver.all) if (o.watched.has(el)) o.cb([entry], o as unknown as IntersectionObserver);
});

let host: HTMLDivElement, ui: Root, bodies = 0;
let resize: (size: number) => void = () => undefined;

function Body({ id }: { id: number }) { useState(() => { bodies += 1; }); return <b data-testid={`body-${id}`}>name {id}</b>; }
function Row({ id, size, active }: { id: number; size: number; active: boolean }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const shown = useRowShown(ref, size, active);
  return <div ref={ref} data-testid={`row-${id}`} style={{ padding: "9px 0" }}><input type="checkbox" />{shown && <Body id={id} />}</div>;
}
function List({ n, active = -1 }: { n: number; active?: number }) {
  const [size, setSize] = useState(400);
  resize = setSize;
  return <main className="app-main">{withRowIndexes(Array.from({ length: n }, (_, i) => <Row key={i} id={i} size={size} active={i === active} />))}</main>;
}

const render = (node: React.ReactNode) => act(async () => { ui.render(<>{node}</>); });
const row = (i: number) => host.querySelector<HTMLElement>(`[data-testid="row-${i}"]`)!;
const body = (i: number) => host.querySelector(`[data-testid="body-${i}"]`);
const skipped = (i: number) => row(i).hasAttribute("data-far"); // index.css: content-visibility hidden

beforeEach(() => {
  FakeObserver.all = []; bodies = 0;
  setLazyPreviews(true);
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  host = document.createElement("div"); document.body.append(host); ui = createRoot(host);
});
afterEach(() => { act(() => ui.unmount()); host.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); setLazyPreviews(true); });

describe("rows far from the screen", () => {
  it("are a frame with a checkbox: only the first 20 of 1,000 are filled", async () => {
    await render(<List n={1000} />);
    expect(bodies).toBe(20);
    expect(host.querySelectorAll("[data-testid^=row-]")).toHaveLength(1000);
    expect(row(900).querySelector("input")).not.toBeNull();
    expect(body(900)).toBeNull();
    expect(skipped(900)).toBe(true); // an empty frame costs the browser nothing either
    expect(row(900).style.getPropertyValue("contain-intrinsic-height")).toBe(""); // its height is the list's own CSS
    expect(skipped(19)).toBe(false);
  });

  it("are filled when they come near, and keep what they have when they are far again", async () => {
    await render(<List n={100} />);
    await report(row(50), true);
    expect(body(50)).not.toBeNull();
    expect(skipped(50)).toBe(false);
    await report(row(50), false);
    expect(body(50)).not.toBeNull();
    expect(skipped(50)).toBe(true);
    expect(row(50).style.getPropertyValue("contain-intrinsic-height")).toBe("406px"); // 424 less its padding: the list does not jump
    await report(row(50), true);
    expect(skipped(50)).toBe(false);
    expect(bodies).toBe(21);
  });

  it("a first row that was scrolled away is skipped too", async () => {
    await render(<List n={100} />);
    await report(row(3), false);
    expect(skipped(3)).toBe(true);
  });

  it("another tab in front hides the whole list: nothing changes in it", async () => {
    await render(<List n={100} />);
    await report(row(3), false, 0);
    expect(skipped(3)).toBe(false);
  });

  it("the active row is always filled, and shows although it is far", async () => {
    await render(<List n={100} active={70} />);
    expect(body(70)).not.toBeNull();
    await report(row(70), false);
    expect(skipped(70)).toBe(false);
  });

  it("a row that is active no more keeps what it has: nothing is made again", async () => {
    await render(<List n={100} active={70} />);
    const before = body(70);
    await render(<List n={100} active={71} />);
    expect(body(70)).toBe(before);
    expect(bodies).toBe(22);
  });

  it("another zoom: every row takes its new height before it is skipped again", async () => {
    await render(<List n={100} />);
    await report(row(3), false);
    await act(async () => resize(200));
    expect(skipped(3)).toBe(false);
    expect(row(3).style.getPropertyValue("contain-intrinsic-height")).toBe("");
    await report(row(3), false, 224);
    expect(row(3).style.getPropertyValue("contain-intrinsic-height")).toBe("206px");
  });

  it("a preview in a row that comes in takes the row's area: nothing is measured for it (2026-12-26)", async () => {
    function Pictured({ id }: { id: number }) {
      const ref = useRef<HTMLDivElement | null>(null), shown = useRowShown(ref, 400);
      return <div ref={ref} data-testid={`row-${id}`}><input type="checkbox" />{shown && <p><LazyPreview size={400}><i data-testid={`body-${id}`} /></LazyPreview></p>}</div>;
    }
    await render(<main className="app-main">{withRowIndexes(Array.from({ length: 60 }, (_, i) => <Pictured key={i} id={i} />))}</main>);
    const measured = vi.spyOn(window, "getComputedStyle");
    await report(row(50), true);
    expect(measured).not.toHaveBeenCalled();
    const waiting = host.querySelector(".lazy-preview")!;
    expect(FakeObserver.all.filter((o) => o.watched.has(waiting)).map((o) => o.options.root)).toEqual(FakeObserver.all.filter((o) => o.watched.has(row(50))).map((o) => o.options.root));
    await report(waiting, true);
    expect(body(50)).not.toBeNull();
  });

  it("look for their scroll area once per list, not once per row (1.4 s for 2,952 rows)", async () => {
    const asked = vi.spyOn(window, "getComputedStyle");
    await render(<List n={600} />);
    expect(FakeObserver.all).toHaveLength(1);
    expect(asked.mock.calls.length).toBeLessThan(20);
  });

  it("with Lazy previews off, or in a browser without the observer, everything is filled at once", async () => {
    setLazyPreviews(false);
    await render(<List n={60} />);
    expect(bodies).toBe(60);
    await act(async () => { setLazyPreviews(true); });
    await render(null);
    vi.stubGlobal("IntersectionObserver", undefined);
    bodies = 0;
    await render(<List n={60} />);
    expect(bodies).toBe(60);
  });
});
