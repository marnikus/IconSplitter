// dbstorage.ts — the app's saved state in the library database (2026-12-24,
// docs/current/sor/state-database.md). Read once at the start into memory, so
// every store still reads in the same moment; every change is sent at once.
//   * changes of one moment are one request, one request is under way at a time;
//   * a helper that does not answer: the changes wait, are kept in the browser
//     (unsent.ts) and tried again; nothing the user sees stops working;
//   * another window or browser saved the same store meanwhile: the upload
//     records are joined (`joins`), of anything else the last change counts;
//   * the app moved to another database: this window stops saving and says so.
import type { StateAnswer, StateDoc, StateGot, StateItem, StatePut } from "../lib/library/state";
import type { KeyStorage } from "./safestorage";
import { dropUnsent, keepUnsent, UNSENT_PREFIX, type UnsentItem } from "./unsent";

export interface StateLink {
  put: (items: readonly StateItem[], path: string) => Promise<StateAnswer<StatePut>>;
  get: (since: number) => Promise<StateAnswer<StateGot>>;
}
/** `problem`: why the last try failed; `moved`: another window chose another database. */
export interface SaveStatus { path: string; waiting: number; problem: string | null; since: number | null; moved: boolean }
/** What there is now, joined into the store — which then saves the result. */
export type Join = (theirs: string) => void;
interface Told { path: string; docs: Record<string, { text: string; rev: number }> }

const RETRY_MS = [500, 1000, 2000, 5000];
/** After a large save (the upload history is over a megabyte) the next one waits this long, unless a small change comes. */
const BIG = 200_000, BIG_PAUSE_MS = 200;
const NO_ROOM = " — and this browser has no room to keep them: leave this page open";

const wait = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });

export class DbStorage implements KeyStorage {
  readonly joins = new Map<string, Join>();
  private readonly texts = new Map<string, string>();
  private readonly revs = new Map<string, number>();
  private readonly dirty = new Set<string>();
  private readonly onWay = new Map<string, string>();
  private readonly slot = `${UNSENT_PREFIX}${Math.random().toString(36).slice(2, 10)}`;
  private readonly link: StateLink;
  private readonly changed: () => void;
  private readonly channel: BroadcastChannel | null;
  private now: SaveStatus;
  private rev: number;
  private changedAt = "";
  private working = false;
  private leaving = false;
  private closed = false;
  private wake: () => void = () => undefined;

  constructor(start: StateGot, link: StateLink, changed: () => void) {
    for (const [key, doc] of Object.entries(start.docs)) this.take(key, doc);
    this.rev = start.rev;
    this.link = link;
    this.changed = changed;
    this.now = { path: start.path, waiting: 0, problem: null, since: null, moved: false };
    this.channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("iconSplitter.state");
    this.channel?.addEventListener("message", (e: MessageEvent<Told>) => { if (e.data.path === this.now.path) this.hear(e.data.docs); });
  }

  // ---- what the stores use

  get(key: string): string | null { return this.texts.get(key) ?? null; }
  keys(): string[] { return [...this.texts.keys()]; }
  set(key: string, text: string): void {
    if (this.texts.get(key) === text) return;
    this.texts.set(key, text);
    this.note(key, text.length);
  }
  remove(key: string): void {
    if (this.texts.delete(key)) this.note(key, 0);
  }

  // ---- saving

  status(): SaveStatus { return this.now; }

  private note(key: string, size: number): void {
    this.dirty.add(key);
    this.changedAt = new Date().toISOString();
    this.say({ waiting: this.dirty.size });
    if (this.leaving) this.keep();
    if (size < BIG && this.now.problem === null) this.wake();
    if (this.working) return;
    this.working = true;
    void Promise.resolve().then(() => this.work());
  }

  /** Until nothing is left to send. */
  private async work(): Promise<void> {
    for (let failed = 0; this.dirty.size > 0 && !this.now.moved && !this.closed;) {
      const { ok, size } = await this.send();
      failed = ok ? 0 : failed + 1;
      const pause = ok ? (size > BIG && this.dirty.size > 0 ? BIG_PAUSE_MS : 0) : RETRY_MS[Math.min(failed, RETRY_MS.length) - 1];
      if (pause > 0) await Promise.race([wait(pause), new Promise<void>((r) => { this.wake = r; })]);
    }
    this.working = false;
  }

  private async send(): Promise<{ ok: boolean; size: number }> {
    const items = [...this.dirty].map((key) => ({ key, text: this.texts.get(key) ?? "", base: this.revs.get(key) ?? 0 }));
    for (const item of items) this.onWay.set(item.key, item.text);
    const got = await this.link.put(items, this.now.path);
    if (this.closed) return { ok: false, size: 0 };
    if (got.ok) this.settle(items, got.value);
    else this.fail(got.reason, got.status === 409);
    return { ok: got.ok, size: items.reduce((n, i) => n + i.text.length, 0) };
  }

  private settle(items: readonly StateItem[], out: StatePut): void {
    this.onWay.clear();
    if (out.before === this.rev) this.rev = out.rev; // nobody else saved in between
    const told: Told["docs"] = {};
    for (const { key, text } of items) {
      const rev = out.saved[key];
      if (rev === undefined) continue;
      this.revs.set(key, rev);
      told[key] = { text, rev };
      if ((this.texts.get(key) ?? "") === text) this.dirty.delete(key); // else it changed meanwhile: once more
    }
    this.channel?.postMessage({ path: this.now.path, docs: told } satisfies Told);
    for (const [key, doc] of Object.entries(out.conflicts)) this.decide(key, doc);
    if (this.dirty.size === 0) dropUnsent(this.slot); else if (this.leaving) this.keep();
    this.say({ waiting: this.dirty.size, problem: null, since: null });
  }

  /** The database has another copy than the one ours was made from: joined, or ours again — now knowingly. */
  private decide(key: string, theirs: StateDoc): void {
    this.revs.set(key, theirs.rev);
    if (theirs.text !== "") this.joins.get(key)?.(theirs.text);
  }

  private fail(reason: string, moved: boolean): void {
    const room = this.keep();
    this.say({ waiting: this.dirty.size, problem: room ? reason : `${reason}${NO_ROOM}`, since: this.now.since ?? Date.now(), moved });
  }

  /** What is not saved yet, kept in the browser; false = no room. */
  private keep(): boolean {
    if (this.dirty.size === 0) return true;
    const items = [...this.dirty].map((key): UnsentItem => {
      const sent = this.onWay.get(key);
      return { key, text: this.texts.get(key) ?? "", base: this.revs.get(key) ?? 0, ...(sent === undefined ? {} : { sent }) };
    });
    return keepUnsent({ slot: this.slot, path: this.now.path, at: this.changedAt, items });
  }

  private say(part: Partial<SaveStatus>): void {
    this.now = { ...this.now, ...part };
    this.changed();
  }

  /** Everything saved? Waits for it, at most `ms`. */
  async flush(ms = 5000): Promise<boolean> {
    const until = Date.now() + ms;
    for (let step = 5; this.dirty.size > 0 && !this.now.moved && Date.now() < until; step = Math.min(step * 2, 250)) {
      this.wake();
      await wait(step);
    }
    return this.dirty.size === 0;
  }

  /** The page goes (or may come back, `gone` false): from now on what is not saved is kept with every change. */
  leave(gone: boolean): void {
    this.leaving = gone;
    if (gone) this.keep();
  }

  // ---- other windows and browsers

  private take(key: string, doc: { text: string; rev: number }): void {
    this.revs.set(key, doc.rev);
    if (doc.text === "") this.texts.delete(key); else this.texts.set(key, doc.text);
  }

  /** Somebody else's saves; one of ours that is not sent yet is not touched — the save itself finds the difference. */
  private hear(docs: Record<string, { text: string; rev: number }>): void {
    for (const [key, doc] of Object.entries(docs)) {
      if (this.dirty.has(key) || doc.rev <= (this.revs.get(key) ?? 0)) continue;
      const before = this.get(key);
      this.take(key, doc);
      const text = this.get(key);
      if (text !== before) window.dispatchEvent(new StorageEvent("storage", { key, oldValue: before, newValue: text }));
    }
  }

  /** What was saved elsewhere since the last look. */
  async pull(): Promise<void> {
    const got = await this.link.get(this.rev);
    if (!got.ok || this.closed) return;
    if (got.value.path !== this.now.path) { this.say({ moved: true, problem: "the app moved to another database — reload this page" }); return; }
    this.hear(got.value.docs);
    this.rev = got.value.rev;
  }

  close(): void {
    this.closed = true;
    this.wake();
    this.channel?.close();
  }
}
