// svg_text_known_late.test.tsx — a preview never stays blank because its file became known between its drawing and its
// own read (2026-12-24): on a fast scroll or zoom an earlier read of the same file ends in exactly that moment, and
// 4 of 1,300 icons of the small preview were left empty.
import { act, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import type { DirHandleLike } from "../src/lib/fs";
import { useSvgText } from "../src/svg/usesvgtext";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { waitUntil } from "./helpers/quiet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("a text known only after the drawing is still shown", async () => {
  const disk = new FakeDir("root"), text = "<svg id='late'/>";
  disk.children.set("a.svg", new FakeFile("a.svg", text.length, 1, text));
  const folder = disk as unknown as DirHandleLike;
  function Preview({ rootRef, late = false }: { rootRef: { current: DirHandleLike | null }; late?: boolean }) {
    const shown = useSvgText(rootRef, 7, "a.svg");
    // between the drawing and the read, the way a running read of the same file ends there
    useLayoutEffect(() => { if (late) rootRef.current = folder; }, [rootRef, late]);
    return <p>{shown ?? "blank"}</p>;
  }
  const host = document.createElement("div"), root = createRoot(host);
  await act(async () => root.render(<Preview key="first" rootRef={{ current: folder }} />));
  await waitUntil(() => host.textContent === text, "read once");
  const unknownYet = { current: null };
  await act(async () => root.render(<Preview key="second" rootRef={unknownYet} late />));
  expect(host.textContent).toBe(text);
  await act(async () => root.unmount());
});
