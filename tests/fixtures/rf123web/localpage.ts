// localpage.ts — the robot's page over the stand-in 123RF, inside this test's own document:
// the REAL in-page steps, no browser.

import { readFileSync } from "node:fs";
import { pageOf, type Rf123Page } from "../../../tools/bridge/rf123web/page.mjs";
import { pageKit } from "../../../tools/bridge/rf123web/steps.mjs";
import { fakeRf123, PAGES } from "./fakeclient.mjs";
import { createRf123State, type FakeFile, type Rf123Flags, type Rf123State } from "./fakestate.mjs";

export const pastedPages = (): Record<string, string> => Object.fromEntries(PAGES.map((name) => [name, readFileSync(`tests/fixtures/rf123web/${name}.html`, "utf8")]));

export interface LocalRf123 { page: Rf123Page; site: Rf123State; calls: string[] }

export function localRf123(files: { ftp?: FakeFile[]; draft?: FakeFile[] }, flags: Rf123Flags = {}): LocalRf123 {
  const site = createRf123State(files, flags);
  const later = <T>(value: T) => new Promise<T>((resolve) => { setTimeout(() => resolve(value), 1); });
  const client = fakeRf123(window, {
    flags, words: site.words, pages: pastedPages(), load: (n: number) => later(site.load(n)), take: () => later(site.take()), refresh: () => later(site.refresh()), proceed: () => later(site.proceed()),
    submit: (ids: string[]) => later(site.submit(ids)), waiting: () => site.ftp.length > 0, note: (what: string) => { site.notes.push(what); },
  });
  const calls: string[] = [];
  const page = pageOf(async (step, arg) => { if (step.name !== "readPage") calls.push(step.name); return step(pageKit(), arg); }, async () => { calls.push("open"); await client.open(); }, location.origin);
  return { page, site, calls };
}

/** Real timing shrunk. What only ends a wait that failed stays long enough for a busy computer. */
export const FAST = {
  pollMs: 1, tickMs: 1, calmReads: 2, loginMs: 1500, humanMs: 1500, loadMs: 1500, emptyMs: 15, reopenMs: 20, arriveMs: 40, stepMs: 900, queueMs: 500, settleMs: 400, idleMs: 150,
  refreshMs: 5, proceedMs: 5, reloadMs: 2, partMs: 120, lookMs: 250, draftMs: 900, restMs: 250, fieldMs: 1500, barMs: 900, againMs: 900, sendMs: 900, lagMs: 2,
};
