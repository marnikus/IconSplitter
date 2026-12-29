// createdrange.ts — types a day into one of the "Created" filter's date fields (ui/CreatedRangeFilter), the way
// a browser's date picker reports it: the input's value, then input + change.
import { act } from "react";
import { settle } from "./quiet";

export async function setDay(scope: ParentNode, testid: string, day: string): Promise<void> {
  const el = scope.querySelector(`[data-testid="${testid}"]`) as HTMLInputElement | null;
  if (el === null) throw new Error(`no date field ${testid}`);
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(el, day);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settle(0);
}
