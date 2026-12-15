// fileload.ts — the ONE way a multi-file read reports itself (RULE 28,
// 2026-12-15, user: "never read anything from file directories — more than one
// file — and not have a progress bar for that"). A read of many files opens a
// FileLoad: it says what is being read, how many files are expected (the total
// may grow while folders are discovered) and how many have settled, and it
// shows as an activity bar at the top of the app (lib/activity → ui/ActivityBars)
// until `end()`. Work that already publishes a tab's busy text uses
// `countedLabel` for the same "N of M" words instead of opening a second bar.
//
// A bar is published at most every PUBLISH_MS (thousands of files must not mean
// thousands of renders), and `delayMs` keeps a read that is over at once from
// flashing a bar: it opens only if the read is still running after the delay.
import { beginActivity, type ActivityHandle } from "./activity";

export interface FileLoad {
  /** `n` more files are about to be read. */
  expect(n: number): void;
  /** `n` files settled — read, missing or unreadable alike. */
  settle(n?: number): void;
  /** The read is over (also after a throw): the bar closes. Safe to call twice. */
  end(): void;
}

export interface FileLoadOptions {
  /** Files known up front; `expect` adds to it. */
  total?: number;
  /** Open the bar only if the read still runs after this long (default 0 = at once). */
  delayMs?: number;
}

export const PUBLISH_MS = 80;

/** "Reading artboard folders · 12 of 611" — the form lib/activity reads its counts from; no total yet = "…". */
export function loadLabel(label: string, done: number, total: number): string {
  return total > 0 ? `${label} · ${Math.min(done, total)} of ${total}` : `${label}…`;
}

const clock = (): number => (typeof performance === "undefined" ? Date.now() : performance.now());

/**
 * A `tick(n)` for work that reports through a tab's busy text: each call adds `n` settled files and hands the
 * new words to `publish` — throttled, and always for the last file.
 */
export function countedLabel(label: string, total: number, publish: (text: string) => void): (n?: number) => void {
  let done = 0;
  let last = -Infinity;
  return (n = 1) => {
    done += n;
    const now = clock();
    if (done < total && now - last < PUBLISH_MS) return;
    last = now;
    publish(loadLabel(label, done, total));
  };
}

interface LoadState { done: number; total: number; bar: ActivityHandle | null; timer: ReturnType<typeof setTimeout> | null; ended: boolean; last: number }

export function beginFileLoad(source: string, label: string, options: FileLoadOptions = {}): FileLoad {
  const s: LoadState = { done: 0, total: Math.max(0, options.total ?? 0), bar: null, timer: null, ended: false, last: -Infinity };
  const open = () => { s.timer = null; if (!s.ended) s.bar = beginActivity(source, loadLabel(label, s.done, s.total)); };
  const show = (force: boolean) => {
    if (s.bar === null) return;
    const now = clock();
    if (!force && now - s.last < PUBLISH_MS) return;
    s.last = now;
    s.bar.update(loadLabel(label, s.done, s.total));
  };
  if ((options.delayMs ?? 0) > 0) s.timer = setTimeout(open, options.delayMs);
  else open();
  return {
    expect: (n) => { s.total += Math.max(0, n); show(false); },
    settle: (n = 1) => { s.done += Math.max(0, n); show(s.done >= s.total); },
    end: () => {
      if (s.ended) return;
      s.ended = true;
      if (s.timer !== null) clearTimeout(s.timer);
      s.bar?.end();
    },
  };
}

/** Runs a multi-file read under a FileLoad that always ends — also when the read throws. */
export async function withFileLoad<T>(load: FileLoad, work: (load: FileLoad) => Promise<T>): Promise<T> {
  try {
    return await work(load);
  } finally {
    load.end();
  }
}

/**
 * Many independent one-file reads counted on ONE bar (a list's thumbnails): the bar belongs to the burst —
 * it opens with the first pending read, its total grows while more are asked for, and it ends when none is
 * pending; the next burst starts from zero. Returns `track(read)`, which passes the read's outcome through.
 */
export function pooledFileLoad(source: string, label: string, delayMs = 0): <T>(read: Promise<T>) => Promise<T> {
  let load: FileLoad | null = null;
  let pending = 0;
  const settled = () => {
    load?.settle();
    pending -= 1;
    if (pending === 0) { load?.end(); load = null; }
  };
  return (read) => {
    if (load === null) load = beginFileLoad(source, label, { delayMs });
    load.expect(1);
    pending += 1;
    void read.then(settled, settled);
    return read;
  };
}
