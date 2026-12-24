// fill.mjs — fills in what Shutterstock misses for ONE file: description, keywords,
// category, "Illustration" and "Commercial", then Save. It reads nothing of that from
// our EPS files (seen on the user's page, 2026-12-23), so the app sends it along. What is
// already there stays. Answers null when the file is ready, else why it is not.

import { StopRun } from "../webdriver/waits.mjs";
import { look, lookCalm, openPage, tick } from "./look.mjs";

export const MIN_WORDS = 5;
export const MIN_KEYWORDS = 7;
export const MAX_KEYWORDS = 50;
/** So many single words without an effect: the keyword field does not work as expected. */
const DEAF_WORDS = 3;

const wordsIn = (text) => text.split(/\s+/).filter((w) => w !== "").length;
const cardOf = (r, id) => r.cards.find((c) => c.id === id);
/** The file's own texts are too short: nothing is wrong with the page then. */
export const TOO_SHORT = `its title and description have fewer than ${MIN_WORDS} words`;
/** A card with a shortened name (`unsure`) is recognized by the name over its form. */
const showsFile = (r, card) => (card.unsure ? (r.form?.title ?? "") !== "" : r.form?.title === card.name.replace(/\s/g, ""));

/** Ticks exactly this file and answers its form; `page.only` = a page on which one click does that. */
async function formOf(page, card, o) {
  const alone = (r) => r.cards.every((c) => c.picked === (c.id === card.id)) && showsFile(r, card);
  if (page.only !== undefined && !alone(await page.read() ?? { cards: [] }) && await page.only(card.id)) await look(page, alone, o.againMs, o);
  for (let r = await page.read(), left = (r?.cards.length ?? 0) + 1; r !== null && left > 0; r = await page.read(), left -= 1) {
    if (cardOf(r, card.id) === undefined) throw new StopRun("page", "a file left the tab while the robot was filling it in");
    const wrong = r.cards.find((c) => c.picked !== (c.id === card.id));
    if (wrong === undefined) break;
    if (!await tick(page, wrong.id, !wrong.picked, o)) throw new StopRun("page", `“${wrong.name}” could not be ticked on the Shutterstock page`);
  }
  const shown = await lookCalm(page, alone, o.fieldMs, o);
  if (shown === null) throw new StopRun("page", "Shutterstock did not show the form of a file");
  return shown.form;
}

/** The full name of a file whose card shows only a part of it. */
export const nameOver = async (page, card, o) => (await formOf(page, card, o)).title;

/** The whole list at once; when the page does not split it, word by word. */
async function addKeywords(page, name, form, file, o) {
  const have = new Set(form.keywords.map((w) => w.toLowerCase()));
  const add = [...new Set(file.keywords.map((w) => w.trim().toLowerCase()))].filter((w) => w !== "" && !have.has(w)).slice(0, MAX_KEYWORDS - have.size);
  const enough = Math.min(MAX_KEYWORDS, have.size + add.length);
  const enter = async (text, count, ms) => {
    await page.typeKeywords(name, text);
    if ((await page.read())?.form?.typed) await page.enterKeywords();
    return look(page, (r) => (r.form?.keywords.length ?? 0) >= count, ms, o);
  };
  if (await enter(add.join(", "), enough, o.wordMs * 2) !== null) return;
  const taken = (await page.read())?.form?.keywords.length ?? 0;
  // The list was split, and some words were refused: enough is there.
  if (taken > have.size + 1 && taken >= MIN_KEYWORDS) return;
  for (const [k, word] of add.entries()) {
    const now = (await page.read())?.form?.keywords ?? [];
    if (k === DEAF_WORDS && now.length === have.size) return; // it takes nothing at all
    if (now.length < MAX_KEYWORDS && !now.some((w) => w.toLowerCase() === word)) await enter(word, now.length + 1, o.wordMs);
  }
}

/** Opens a list of the form and picks a name; stops with the names it offers when that one is not there. */
export async function choose(page, field, name, o) {
  await page.openChoices(field);
  const quick = { ...o, pollMs: Math.min(o.pollMs, o.tickMs) };
  let names = null;
  await look(page, async () => { names = await page.choices(); return names !== null && names.length > 0; }, o.againMs, quick);
  if (names === null) throw new StopRun("page", "Shutterstock’s list of categories did not open");
  if (await page.pick(name) !== false) return;
  await page.closeChoices();
  throw new StopRun("page", `Shutterstock has no category “${name}”. It offers: ${names.join(", ").slice(0, 300)}`);
}

/** What the form still misses, in words; "" when it is complete. */
function missing(form) {
  if (wordsIn(form.description) < MIN_WORDS) return `its description has fewer than ${MIN_WORDS} words`;
  if (form.keywords.length < MIN_KEYWORDS) return `it has ${form.keywords.length} keywords — Shutterstock wants at least ${MIN_KEYWORDS}`;
  if (form.category === "") return "it has no category";
  if (form.imageType !== "illustration") return "Shutterstock does not take it for an illustration";
  return form.commercial ? "" : "it is not set to Commercial";
}

/** Presses Save and waits until the file needs no attention; some pages show that only after a load. */
async function save(page, card, at, o) {
  if (await page.save() === false) return "it could not be saved on Shutterstock";
  let errors = "";
  const good = await look(page, (r) => { errors = r.form?.errors || errors; return cardOf(r, card.id)?.attention === false; }, o.savedMs, o);
  if (good !== null) return null;
  const fresh = await openPage(page, at, o);
  o.phase("filling");
  if (cardOf(fresh, card.id)?.attention === false) return null;
  return `Shutterstock still says “Needs attention”${errors === "" ? "" : `: ${errors}`}`;
}

/** `file` = { description, keywords } from the app; `at` = the page of the tab the file is on. */
export async function fillFile(page, card, { file, category, at }, o) {
  o.tally.now(card.name);
  const form = await formOf(page, card, o);
  if (wordsIn(form.description) < MIN_WORDS) {
    if (wordsIn(file.description) < MIN_WORDS) return TOO_SHORT;
    await page.setDescription(card.name, file.description);
  }
  if (form.keywords.length < MIN_KEYWORDS) await addKeywords(page, card.name, form, file, o);
  if (form.category === "") await choose(page, "category1", category, o);
  if (form.imageType !== "illustration") await choose(page, "imageType", "Illustration", o);
  if (!form.commercial) await page.commercial();
  let last = form;
  const done = await look(page, (r) => { last = r.form ?? last; return showsFile(r, card) && missing(r.form) === ""; }, o.againMs, o);
  return done === null ? missing(last) || "its form could not be filled in" : save(page, card, at, o);
}
