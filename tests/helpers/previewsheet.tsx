// previewsheet.tsx — what the tests of the grid previews (docs/current/sor/upload-small-preview.md) share: a panel mounted
// like in the app, and the gestures on its sheet. `ids` is the sheet's test id: "upload-sheet", "stock-sheet".
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { HistoryProvider } from "../../src/state/HistoryProvider";
import HistoryBar from "../../src/ui/HistoryBar";

export interface SheetHarness {
  host: HTMLDivElement;
  q: (testid: string) => HTMLElement | null;
  render: (panel: ReactElement) => Promise<void>;
  click: (testid: string, init?: MouseEventInit) => Promise<void>;
  press: (key: string, target?: EventTarget) => Promise<void>;
  /** The ids on the sheet, in its order. */
  cells: () => string[];
  cell: (id: string) => HTMLElement;
  /** The markup drawn for an icon; "" while nothing is. */
  drawn: (id: string) => string;
  hover: (id: string) => Promise<void>;
  end: () => Promise<void>;
}

export const wait = (ms = 0): Promise<void> => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

export function sheetHarness(ids: string): SheetHarness {
  const host = document.createElement("div");
  host.className = "app-main";
  document.body.append(host);
  const root: Root = createRoot(host);
  const q = (testid: string) => host.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
  const send = async (node: EventTarget, event: Event, ms = 0) => { await act(async () => { node.dispatchEvent(event); }); await wait(ms); };
  const cell = (id: string) => q(`${ids}-cell-${id}`)!;
  return {
    host, q, cell,
    render: (panel) => act(async () => root.render(<HistoryProvider>{panel}<HistoryBar /></HistoryProvider>)),
    click: (testid, init = {}) => send(q(testid)!, new MouseEvent("click", { bubbles: true, ...init })),
    press: (key, target = document.body) => send(target, new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })),
    cells: () => [...host.querySelectorAll(`[data-testid^="${ids}-cell-"]`)].map((n) => n.getAttribute("data-sheet-id")!),
    drawn: (id) => cell(id).querySelector(".svg-sheet-art")?.shadowRoot?.innerHTML ?? "",
    hover: (id) => send(cell(id), new MouseEvent("mouseover", { bubbles: true }), 260),
    end: async () => { await act(async () => root.unmount()); host.remove(); },
  };
}
