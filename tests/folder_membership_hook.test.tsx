// @vitest-environment happy-dom
// folder_membership_hook.test.tsx — which added folder holds each icon is read through the helper like a scan (2026-12-26,
// src/svg/usefoldermembership.ts; docs/current/sor/folder-reading.md). With two folders open the page asked the browser
// for 6,716 folders one by one, right when the user began to move the mouse; Chrome cleaned them up in one long pause.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { combineRoots } from "../src/lib/combinedroot";
import type { DirHandleLike } from "../src/lib/fs";
import type { SvgRow } from "../src/svg/types";
import { FakeDir, FakeFile } from "./helpers/fakefs";

const open = vi.hoisted(() => ({ asked: [] as string[][], from: null as unknown, closed: 0 }));
vi.mock("../src/state/folderscan", () => ({ openFolder: async (_root: unknown, dirs: string[]) => { open.asked.push(dirs); return { from: open.from, fast: true, close: () => { open.closed += 1; } }; } }));
import { useFolderMembership } from "../src/svg/usefoldermembership";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function folder(name: string, dir: string, file: string): FakeDir {
  const root = new FakeDir(name), inner = new FakeDir(dir);
  inner.children.set(file, new FakeFile(file, 1, 1, "x")); root.children.set(dir, inner);
  return root;
}
const row = (relPath: string) => ({ source: { relPath } }) as unknown as SvgRow;

it("reads the icons' folders in one look, and closes it", async () => {
  const picked = await combineRoots(folder("a", "fruit", "apple.png") as unknown as DirHandleLike, folder("b", "tools", "saw.png") as unknown as DirHandleLike);
  open.from = await combineRoots(folder("a", "fruit", "apple.png") as unknown as DirHandleLike, folder("b", "tools", "saw.png") as unknown as DirHandleLike);
  const byBrowser = vi.spyOn(picked, "getDirectoryHandle");
  const rootRef = { current: picked }, rows = [row("fruit/apple.png"), row("tools/saw.png"), row("tools/gone.png")];
  let map: ReadonlyMap<string, number> | undefined;
  function Probe() { map = useFolderMembership(rootRef, 1, rows); return null; }
  const host = document.createElement("div"), ui = createRoot(host);
  await act(async () => { ui.render(<Probe />); });
  await vi.waitFor(() => { expect(map?.get("tools/saw.png")).toBe(1); });
  expect(map?.get("fruit/apple.png")).toBe(0);
  expect(open.asked).toEqual([["fruit", "tools"]]);
  expect(open.closed).toBe(1);
  expect(byBrowser).not.toHaveBeenCalled();
  act(() => ui.unmount());
});
