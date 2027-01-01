// removed_row_returns.test.ts — Undo of a removal shows the row at once in SVG to upload and Upload (2027-01-01, user: "if I
// removed an icon it is impossible to undo"). The icon was back in the database at once, but the list showed it only after
// all its 4,426 rows had been read and made again: 6 seconds in which the undo seemed to have done nothing. The row that
// left is kept and put back at its place; the reading of the whole list follows as before.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { takenRows } from "../src/lib/takenrows";
import type { ExportedItem } from "../src/lib/stockupload/types";
import { resetAppStore } from "../src/state/appstore";
import { reactToStockReviews } from "../src/stockupload/removerows";
import { reactToUploadReviews } from "../src/upload/removerows";
import type { UploadRow } from "../src/upload/types";

beforeEach(() => resetAppStore());

describe("takenRows", () => {
  const list = (ids: string) => ids.split("").map((id) => ({ id }));
  const names = (rows: readonly { id: string }[]) => rows.map((r) => r.id).join("");
  const leave = (rows: { id: string }[], gone: string, t: ReturnType<typeof takenRows<{ id: string }>>) => { t.take(rows, (r) => gone.includes(r.id)); return rows.filter((r) => !gone.includes(r.id)); };

  it("puts rows back at their places, one removal after the other and several at once", () => {
    const t = takenRows<{ id: string }>((r) => r.id);
    let rows = leave(leave(list("abcdef"), "b", t), "de", t);
    expect(names(rows)).toBe("acf");
    rows = [...t.putBack(rows, (r) => "de".includes(r.id))];
    expect(names(rows)).toBe("acdef");
    expect(names(t.putBack(rows, (r) => r.id === "b"))).toBe("abcdef");
  });

  it("gives the same list when nothing of it was kept, never a row twice, and each only once", () => {
    const t = takenRows<{ id: string }>((r) => r.id), rows = list("abc");
    expect(t.putBack(rows, () => true)).toBe(rows);
    t.take(rows, (r) => r.id === "b");
    expect(t.putBack(rows, () => true)).toBe(rows); // it is listed again already: another reading was faster
    expect(names(t.putBack(list("ac"), () => true))).toBe("ac");
  });

  it("keeps the newest ones only", () => {
    const t = takenRows<{ id: string }>((r) => r.id, 2);
    leave(list("abc"), "abc", t);
    expect(names(t.putBack([], () => true))).toBe("bc");
  });
});

describe("the lists", () => {
  it("SVG to upload: declined and approved again, the row is there before the list is read again", () => {
    let rows = ["a", "b", "c"].map((id) => ({ source: { id }, running: null }) as unknown as UploadRow);
    const setRowsFn = vi.fn((fn: (r: UploadRow[]) => UploadRow[]) => { rows = fn(rows); }), taken = takenRows<UploadRow>((r) => r.source.id);
    const react = (review: "declined" | "approved") => reactToUploadReviews({ rows, setRowsFn, taken }, [{ id: "b", review }]);
    const was = rows[1];
    expect(react("declined")).toEqual({ rescan: false });
    expect(rows.map((r) => r.source.id)).toEqual(["a", "c"]);
    expect(react("approved")).toEqual({ rescan: true });
    expect(rows.map((r) => r.source.id)).toEqual(["a", "b", "c"]);
    expect(rows[1]).toBe(was);
  });

  it("Upload: a sheet by its own id, an icon by the id of its source", () => {
    const item = (id: string, source?: string) => ({ id, ...(source === undefined ? {} : { source: { id: source } }) }) as unknown as ExportedItem;
    let items = [item("art-1"), item("x", "pair_x"), item("art-2")];
    const taken = takenRows<ExportedItem>((it) => it.id), setItems = (next: ExportedItem[]) => { items = next; };
    const react = (id: string, review: "declined" | "approved") => reactToStockReviews({ items, setItems, taken }, [{ id, review }]);
    react("art-1", "declined"); react("pair_x", "declined");
    expect(items.map((it) => it.id)).toEqual(["art-2"]);
    expect(react("pair_x", "approved")).toEqual({ rescan: true });
    react("art-1", "approved");
    expect(items.map((it) => it.id)).toEqual(["art-1", "x", "art-2"]);
  });
});
