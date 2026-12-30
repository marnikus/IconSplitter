// pluginlink.mjs — the line between the helper and the plugin in the user's Chrome. A page or a plugin can only ask, so
// the plugin asks "what next?" and the question is held until there is something to do, or for a while; the next question
// brings the answer to the last task. One task at a time, in the order they were given.

import { randomUUID } from "node:crypto";

/** Shorter than the 30 s after which Chrome puts a quiet worker to sleep. */
const HOLD_MS = 20_000;
/** Between two questions: on a busy computer Chrome gives a plugin no turn for a while (20 s seen, 2026-12-30). A closed Chrome is known at once, by the held question. Then: until the clock of a plugin that sleeps asks again. */
const NEXT_MS = 25_000;
const CLOCK_MS = 40_000;
const TASK_MS = 120_000;
/** "closed" is the word the runs know a lost window by (../webdriver/session.mjs). */
const LOST = "the plugin in Chrome does not answer any more: was Chrome closed?";

export function createPluginLink({ now = Date.now, holdMs = HOLD_MS, nextMs = NEXT_MS, clockMs = CLOCK_MS } = {}) {
  /** Held questions by who asks: a second Chrome may have the plugin too. */
  const held = new Map();
  const waiting = [];
  const working = new Map();
  const offered = new Map();
  let owner = null, seen = { who: null, at: -Infinity }, old = -Infinity, last = 0;

  /** The held question of the Chrome this run belongs to; the first one that asks is it. */
  const asker = () => (owner === null ? held.keys().next().value : held.has(owner) ? owner : undefined);
  const settle = (id, how) => {
    const task = working.get(id);
    if (task === undefined) return;
    clearTimeout(task.timer);
    working.delete(id);
    how(task);
  };
  const limit = (task, ms) => {
    clearTimeout(task.timer);
    task.timer = setTimeout(() => {
      if (waiting.includes(task)) waiting.splice(waiting.indexOf(task), 1);
      settle(task.id, () => task.reject(new Error(LOST)));
    }, ms);
  };
  const hand = () => {
    const who = asker();
    if (waiting.length === 0 || who === undefined) return;
    const task = waiting.shift();
    owner = who;
    task.to = who;
    limit(task, task.ms);
    held.get(who)({ id: task.id, ...task.job });
  };
  /** The task handed to `who` that is not the last one it got: the line broke on the way, so it was not begun and may be given again. */
  const again = (who, got) => {
    const task = [...working.values()].find((one) => one.to === who && one.id !== got && !waiting.includes(one));
    if (task !== undefined) waiting.unshift(task);
  };
  const here = () => held.size > 0 || working.size > waiting.length || now() - seen.at < nextMs;

  return {
    /** The plugin's question, with the answer to its last task and the number of the last one it got. Resolves with the next task, or {} for "ask again". `gone(fn)` = tell when the line breaks. */
    ask({ who, done = null, last: got = null }, gone = () => undefined) {
      if (done !== null) settle(done.id, (task) => task.resolve(done.wrong === undefined ? { value: done.value } : { wrong: String(done.wrong) }));
      again(who, got);
      return new Promise((resolve) => {
        held.get(who)?.({});
        const answer = (task) => {
          clearTimeout(timer);
          if (held.get(who) === answer) held.delete(who);
          seen = { who, at: now() };
          resolve(task);
        };
        const timer = setTimeout(answer, holdMs, {});
        held.set(who, answer);
        gone(() => { answer({}); seen = { who: null, at: -Infinity }; });
        hand();
      });
    },
    /** A plugin of other files than this helper’s asked. */
    noteOld() { old = now(); },
    /** Gives a task; resolves with { value } or { wrong }, rejects when nobody takes it or answers. */
    send(job, ms = TASK_MS) {
      return new Promise((resolve, reject) => {
        last += 1;
        const task = { id: last, job, ms, resolve, reject, timer: null };
        working.set(task.id, task);
        waiting.push(task);
        limit(task, clockMs);
        hand();
      });
    },
    /** "here" = it asks; "old" = one of other files does; "away" = none. */
    state: () => (here() ? "here" : now() - old < clockMs ? "old" : "away"),
    /** Waits for it as long as its clock may sleep. */
    async ready(ms = clockMs) {
      for (const end = Date.now() + ms; !here() && Date.now() < end;) await new Promise((resolve) => { setTimeout(resolve, 100); });
      return here();
    },
    /** A new run: whichever Chrome asks may take it. */
    free() { owner = null; },
    /** What nobody took yet is not given out any more: the run it belonged to is over. */
    drop() { for (const task of waiting.splice(0)) settle(task.id, () => task.reject(new Error(LOST))); },
    /** The Chrome of this run is still there. */
    owned: () => owner !== null && here() && (held.has(owner) || working.size > waiting.length || seen.who === owner),
    /** A file for the next task: the word it is asked for by, until `withdraw`. */
    offer(file) { const word = randomUUID(); offered.set(word, file); return word; },
    withdraw(words) { for (const word of words) offered.delete(word); },
    fileOf: (word) => offered.get(word) ?? null,
  };
}
