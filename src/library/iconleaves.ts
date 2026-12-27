// library/iconleaves.ts — what went with an icon that left the database (2026-12-28, docs/current/sor/library-icon-leaves.md;
// user: "the single artboard that includes only this icon should be removed from the DB as well. If a sheet contains only
// removed and declined icons it should be removed also… this incomplete sheet is no longer valid and waits"). The helper
// decides it in one step (tools/bridge/library/leaving.mjs) and names the sheets; here is what the app says about them.
import type { LeftWithIcons, NamedSheet } from "../lib/library/client";

/** `gone`: nothing was left on them, they were removed. `waiting`: they have an empty cell now. `back`: ids of those an approval brought back. */
export interface SheetNews { gone: readonly NamedSheet[]; waiting: readonly NamedSheet[]; back: readonly string[] }

/** null = no sheet had one of the icons (or an older helper answered, which names none). */
export function sheetNewsOf({ artboards = [], waiting = [] }: LeftWithIcons): SheetNews | null {
  return artboards.length + waiting.length === 0 ? null : { gone: artboards, waiting, back: [] };
}

/** What the app is told: `left` with the icons, or came `back` with them. Nothing at all when no sheet had one. */
export function newsWithSheets(left: SheetNews | null, back: readonly string[]): { sheets?: SheetNews } {
  return left === null && back.length === 0 ? {} : { sheets: { gone: [], waiting: [], ...left, back } };
}

function named(sheets: readonly NamedSheet[]): string {
  const names = sheets.slice(0, 2).map((s) => `“${s.name}”`);
  if (sheets.length <= 2) return names.join(" and ");
  return `${names.join(", ")} and ${sheets.length - 2} more`;
}

export interface LeaveWords { title: string; detail: string }
/** One line for all of it; null when no sheet is concerned. `icons`: how many left. */
export function leaveWords(news: SheetNews, icons: number): LeaveWords | null {
  const { gone, waiting } = news;
  if (gone.length + waiting.length === 0) return null;
  const one = (list: readonly unknown[]) => list.length === 1;
  const parts = [
    ...(waiting.length > 0 ? [`${named(waiting)} ${one(waiting) ? "has an empty cell now: fill it" : "have empty cells now: fill them"} in the SVG builder, before that ${one(waiting) ? "it goes" : "they go"} to no stock`] : []),
    ...(gone.length > 0 ? [`${named(gone)} had no other icon and ${one(gone) ? "was" : "were"} removed from the database`] : []),
  ];
  return { title: icons === 1 ? "The icon left its sheets" : `${icons === 0 ? "Icons" : `${icons} icons`} left their sheets`, detail: `${parts.join(" · ")} — Undo brings everything back` };
}
