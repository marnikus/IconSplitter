// creativetitlerun.ts — asks Gemini for the short Creative Market titles (words only, no picture), with the key and the
// model of "SVG to upload". Titles that come back too long are asked for once more, then cut at a word.

import { buildGeminiTextRequest } from "../lib/upload/gemini";
import { cutTitle, fitsTitle, parseTitles, titlePrompt, TITLE_SECOND_ASK, type TitleSource } from "../lib/stockupload/shorttitle";
import { redact } from "../lib/svgsecret";
import { log } from "../log/logstore";
import { loadGeminiConfig } from "../upload/configstore";
import { loadGeminiKey } from "../upload/keystore";
import { sendWithPolicy } from "../upload/runmetadata";
import { creativeTitleOf, saveCreativeTitles, withoutCreativeTitle, type TitledItem } from "./creativetitles";
import { creativeTitlesSpec } from "./stockuploadlog";

/** In one question; a run has at most 100. */
const AT_ONCE = 50;
export const NO_GEMINI_KEY = "no Gemini key is saved: enter it in SVG to upload, or write the short title by hand (row → Metadata)";

export interface TitleRun { signal?: AbortSignal; /** Also for items that have one. */ again?: boolean }
/** `reason` = why some have none; null = all have one. */
export interface TitlesDone { made: number; reason: string | null }

const sourceOf = ({ record }: TitledItem): TitleSource => ({ title: record.metadata?.title ?? "", tags: record.metadata?.tags ?? [] });

type Answer = { ok: true; titles: Array<string | null> } | { ok: false; reason: string };

async function ask(items: readonly TitledItem[], apiKey: string, signal?: AbortSignal, most?: number): Promise<Answer> {
  const sent = await sendWithPolicy({ config: loadGeminiConfig(), apiKey, request: buildGeminiTextRequest(titlePrompt(items.map(sourceOf), most)), signal, deps: {} });
  if (sent.outcome === "cancelled") return { ok: false, reason: "cancelled" };
  if (sent.failure !== null) return { ok: false, reason: `Gemini did not answer: ${redact(sent.failure.message, apiKey)}` };
  return { ok: true, titles: parseTitles(sent.text, items.length) };
}

/** One question, and a second one for what came back too long. An item Gemini left out stays without; one that was given a title by hand meanwhile keeps it. */
async function writeSome(items: readonly TitledItem[], apiKey: string, { signal, again = false }: TitleRun): Promise<{ made: number; reason: string | null }> {
  const first = await ask(items, apiKey, signal);
  if (!first.ok) return { made: 0, reason: first.reason };
  const got = new Map(items.map((item, k) => [item, first.titles[k]]));
  const long = items.filter((item) => { const title = got.get(item); return typeof title === "string" && !fitsTitle(title); });
  const second = long.length === 0 ? null : await ask(long, apiKey, signal, TITLE_SECOND_ASK);
  for (const [k, item] of long.entries()) got.set(item, cutTitle((second?.ok === true ? second.titles[k] : null) ?? got.get(item)!));
  const made = [...got].filter((pair): pair is [TitledItem, string] => pair[1] !== null);
  saveCreativeTitles(again ? made : made.filter(([item]) => creativeTitleOf(item) === null));
  return { made: made.length, reason: made.length === items.length ? null : "Gemini’s answer had no title for it" };
}

async function writeAll(items: readonly TitledItem[], run: TitleRun): Promise<TitlesDone> {
  const open = run.again === true ? items : withoutCreativeTitle(items), done: TitlesDone = { made: 0, reason: null };
  if (open.length === 0) return done;
  const apiKey = await loadGeminiKey();
  if (apiKey === null) return { made: 0, reason: NO_GEMINI_KEY };
  for (let i = 0; i < open.length && run.signal?.aborted !== true; i += AT_ONCE) {
    const part = await writeSome(open.slice(i, i + AT_ONCE), apiKey, run);
    done.made += part.made;
    done.reason ??= part.reason;
  }
  log(creativeTitlesSpec({ asked: open.length, made: done.made }));
  return done;
}

let last: Promise<unknown> = Promise.resolve();

/** Writes the missing titles. One call at a time: the upload waits for the one the confirmation started, and pays for none twice. */
export function writeCreativeTitles(items: readonly TitledItem[], run: TitleRun = {}): Promise<TitlesDone> {
  const mine = last.then(() => writeAll(items, run)).catch((error): TitlesDone => ({ made: 0, reason: error instanceof Error ? error.message : String(error) }));
  last = mine;
  return mine;
}
