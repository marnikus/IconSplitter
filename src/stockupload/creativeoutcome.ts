// creativeoutcome.ts — what became of the products ⏱ Auto upload sent to Creative Market, in one sentence
// for its line, and whether it worked. Pure.

import type { CreativeMade, CreativeOutcome } from "../lib/stockupload/creativemarket";
import type { FactoryEnd } from "./factoryrun";
import { products } from "./creativewords";

export interface OutcomeWords { text: string; /** Something is not as the user wished it. */ err: boolean; /** Nothing is: it counts as a failure. */ failed: boolean }

const counted = (n: number, words: string): string[] => (n > 0 ? [`${products(n)} ${words}`] : []);
const why = (notes: readonly string[]): string => { const said = [...new Set(notes)].find((note) => note !== ""); return said === undefined ? "" : ` (${said})`; };

/** What is there now: "2 products published, 1 product saved as draft (…)". */
export function madeWords({ products: made }: CreativeOutcome): string {
  const of = (state: CreativeMade["state"]) => made.filter((p) => p.state === state), drafts = of("draft");
  return [...counted(of("published").length, "published"), ...counted(drafts.length, `saved as draft${why(drafts.map((p) => p.note))}`), ...counted(of("unknown").length, "not known: look at your products there")].join(", ");
}

export function outcomeWords(creative: CreativeOutcome, { reason }: FactoryEnd): OutcomeWords {
  const { publish, asked, products: made } = creative, of = (state: CreativeMade["state"]) => made.filter((p) => p.state === state);
  const failed = of("failed"), lost = failed.length + Math.max(0, asked - made.length);
  const wished = publish ? of("published").length : of("draft").length + of("published").length;
  const notMade = counted(lost, `not made: ${failed.find((p) => p.note !== "")?.note ?? reason ?? "no reason given"}`);
  const text = [madeWords(creative), ...notMade].filter((words) => words !== "").join(", ");
  return { text: wished > 0 ? text : `None was ${publish ? "published" : "made"}: ${text}`, err: wished < asked, failed: wished === 0 };
}
