// shorttitle.ts — the title of a product on Creative Market: at most 36 characters, seen on its page ("Product title is
// too long. (47 / 36 characters)", user 2026-12-27). A longer metadata title gets a short twin from Gemini: "ask generate
// metadata before uploading vs gemini so it shorter than this limit". What is asked and how the answer is read; the
// titles are kept by stockupload/creativetitles.ts.

import { isRecord } from "../isrecord";
import { cutAtWord } from "./creativemarket";

export const CREATIVE_TITLE_MOST = 36;
/** Asked a second time with room to spare: a model counts letters badly. */
export const TITLE_SECOND_ASK = 28;

export interface TitleSource { title: string; tags: readonly string[] }

export const fitsTitle = (title: string): boolean => title.trim() !== "" && title.trim().length <= CREATIVE_TITLE_MOST;

/** One line, no quotes around it, no full stop. */
export const cleanTitle = (raw: string): string => raw.replace(/\s+/g, " ").trim().replace(/^["'“”‘’`*]+|["'“”‘’`*.]+$/g, "").trim();

const one = ({ title, tags }: TitleSource, k: number): string => `${k + 1}. ${title}${tags.length > 0 ? ` (keywords: ${tags.slice(0, 8).join(", ")})` : ""}`;

export function titlePrompt(sources: readonly TitleSource[], most = CREATIVE_TITLE_MOST): string {
  return `You name icon products for a design marketplace. Below are ${sources.length} products, each with its long title and some keywords.
Write a new title for each one.
- At most ${most} characters, spaces included. Count them.
- Begin with the subject a buyer searches for. Say that it is icons when there is room.
- Plain English, Title Case, "&" instead of "and".
- No quotes, no full stop, no emoji, no brand names, no praise such as "best" or "premium".
- No two titles alike.
Answer with a JSON array only, one entry for each product: [{"n": 1, "title": "Accounting & Bookkeeping Icons"}]

${sources.map(one).join("\n")}`;
}

function listIn(text: string): unknown[] {
  try {
    const list: unknown = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

/** One title per product, in the order they were asked; null where the answer has none. */
export function parseTitles(text: string, count: number): Array<string | null> {
  const titles: Array<string | null> = Array.from({ length: count }, () => null);
  for (const entry of listIn(text)) {
    const n = isRecord(entry) ? Number(entry.n) : NaN, title = isRecord(entry) && typeof entry.title === "string" ? cleanTitle(entry.title) : "";
    if (Number.isInteger(n) && n >= 1 && n <= count && title !== "") titles[n - 1] = title;
  }
  return titles;
}

/** The last resort: cut at a word, and no "and" or "of" left hanging. */
export function cutTitle(title: string): string {
  return cutAtWord(cleanTitle(title), CREATIVE_TITLE_MOST).replace(/(?:\s+(?:and|or|of|for|with|the|a|an|in|on|to|&))+$/i, "");
}
