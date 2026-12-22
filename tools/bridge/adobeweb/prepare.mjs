// prepare.mjs — makes the files of one page of tab New ready (green dot):
//   select all → AI box, category, "people or property" = No → visit each file
//   that is still red and shorten a title over 200 characters → select all once
//   more and check that Adobe kept every answer → save.
// The last check is needed: a file without a category gets an automatic one from
// Adobe, and that answer can arrive after ours.

import { ADOBE_TITLE_MAX, shortenTitle } from "./titles.mjs";
import { checkCancel, sleep, StopRun, until, untilCalm } from "./waits.mjs";

const usable = (tile) => tile.state === "red" || tile.state === "ready";
const allPicked = (tiles) => tiles.filter(usable).every((t) => t.selected);

/** The first answer the selected files do not have yet, or null when all are given. */
export function missingAnswer(panel, want) {
  if (panel === null || panel.category === null) return "wait"; // Adobe is still suggesting a category
  if (want.ai !== "keep" && panel.ai !== want.ai) return "ai";
  if (panel.category !== want.category) return "category";
  return panel.noPeople && panel.answered ? null : "people";
}

const WORDS = { wait: "the category", ai: "the generative AI box", category: "the category", people: "“Recognizable people or property: No”" };

async function giveAnswer(page, missing, want) {
  if (missing === "ai") return page.toggleAi();
  if (missing === "category") return page.setCategory(want.category);
  return missing === "people" ? page.setNoPeople() : null;
}

/** Selects every file and gives the three answers, until two readings in a row show them all. */
export async function answerAll(page, want, o) {
  let kept = 0;
  let missing = "wait";
  const done = await until(page.read, async (r) => {
    if (!r.tiles.some(usable)) return true; // nothing here can be answered
    if (!allPicked(r.tiles)) { kept = 0; await page.selectAll(); return false; }
    missing = missingAnswer(r.panel, want);
    kept = missing === null ? kept + 1 : 0;
    if (missing !== null) await giveAnswer(page, missing, want);
    return kept >= 2;
  }, o.fieldMs, o);
  if (done === null) throw new StopRun("page", `Adobe did not keep ${WORDS[missing] ?? "the answers"} for the selected files`);
}

/** Why a file stays red, in words the user can act on. */
export function reasonOf(panel) {
  if (panel === null) return "Adobe did not show this file’s details";
  if (panel.title !== null && !/\p{L}|\p{N}/u.test(panel.title)) return "it has no title";
  if (panel.title !== null && panel.title.length > ADOBE_TITLE_MAX) return `its title is longer than ${ADOBE_TITLE_MAX} characters`;
  if (panel.keywords !== null && panel.keywords < 5) return `it has ${panel.keywords} keyword${panel.keywords === 1 ? "" : "s"} — Adobe wants at least 5`;
  if (panel.keywords !== null && panel.keywords > 49) return `it has ${panel.keywords} keywords — Adobe takes at most 49`;
  if (panel.leftOut) return "“Include in submission” is switched off for it on Adobe";
  return "Adobe still marks it red — open it on Adobe to see why";
}

const onlyThis = (index, id) => (r) => r.tiles[index]?.selected === true && r.tiles.filter((t) => t.selected).length === 1
  && r.panel !== null && r.panel.ids.length === 1 && (id === null || r.panel.ids[0] === id);

/** Opens one file alone; its panel, or null when Adobe never showed it. */
async function openFile(page, index, id, o) {
  checkCancel(o);
  await page.selectOne(index);
  const alone = onlyThis(index, id);
  const r = await untilCalm(page.read, (now) => alone(now) && now.panel.category !== null, o.tileMs, o);
  return r?.panel ?? null;
}

/** One red file: shorten its title when that is the reason; else say why it stays. */
async function repairFile(page, index, id, o) {
  const panel = await openFile(page, index, id, o);
  const file = { id: panel?.ids[0] ?? id ?? `#${index + 1}`, name: panel?.name ?? "" };
  o.tally.now(file.name);
  if (panel !== null && (panel.title ?? "").length > ADOBE_TITLE_MAX) {
    const title = shortenTitle(panel.title);
    checkCancel(o);
    await page.setTitle(file.id, title);
    const kept = await until(page.read, (r) => r.panel?.title === title, o.tileMs, o);
    if (kept !== null) o.tally.shortened(file);
  }
  const green = await until(page.read, (r) => r.tiles[index]?.state === "ready", Math.min(o.tileMs, 3000), o);
  if (green !== null) { o.tally.freed(file.id); return; }
  o.tally.stuck({ ...file, reason: reasonOf((await page.read())?.panel ?? null) });
}

/** Opens the left files of this page that have no name yet, at most 20, just to read it. True when it opened any. */
export async function learnNames(page, tiles, o) {
  const wanted = new Set(o.tally.nameless());
  const open = tiles.map((t, index) => ({ ...t, index })).filter((t) => usable(t) && wanted.has(t.id)).slice(0, 20);
  for (const t of open) {
    const panel = await openFile(page, t.index, t.id, o);
    if (panel !== null) o.tally.stuck({ id: t.id, name: panel.name, reason: "" });
  }
  return open.length > 0;
}

/** Presses Save work and waits until Adobe has nothing left to save. */
export async function saveWork(page, o) {
  o.tally.phase("saving");
  checkCancel(o);
  const now = await until(page.read, (r) => !r.saving, o.saveMs, o);
  if (now !== null && !now.canSave) return;
  await page.save();
  await sleep(o.pollMs, o.signal);
  // Files Adobe could not save keep the button on: calm is enough then.
  const saved = await untilCalm(page.read, (r) => !r.saving && !r.loading, o.saveMs, o);
  if (saved === null) throw new StopRun("page", "Adobe did not finish saving the changes in time");
}

/** Prepares the open page. Answers the ids that are ready now, and how many files the page holds. */
export async function preparePage(page, want, o) {
  o.tally.phase("answers");
  await answerAll(page, want, o);
  o.tally.done("answers");
  const seen = await untilCalm(page.read, () => true, o.fieldMs, o);
  const red = (seen?.tiles ?? []).map((t, index) => ({ ...t, index })).filter((t) => t.state === "red" && !o.tally.isStuck(t.id));
  if (red.length > 0) o.tally.phase("titles");
  for (const tile of red) await repairFile(page, tile.index, tile.id, o);
  if (red.length > 0) { o.tally.done("titles"); await answerAll(page, want, o); }
  await saveWork(page, o);
  await answerAll(page, want, o); // the automatic category may have landed during the save
  await saveWork(page, o);
  o.tally.done("saved");
  const last = await untilCalm(page.read, () => true, o.fieldMs, o);
  const tiles = last?.tiles ?? [];
  noteLeft(tiles, o);
  if (await learnNames(page, tiles, o)) await answerAll(page, want, o); // everything selected again, as before
  return { ready: tiles.filter((t) => t.state === "ready").map((t) => t.id), files: tiles.length };
}

/** Files that will stay on Adobe, each with the reason; a file that turned green is free again. */
function noteLeft(tiles, o) {
  for (const t of tiles) {
    if (t.state === "ready" && !t.saveFailed && !o.tally.isRefused(t.id)) o.tally.freed(t.id);
    if (t.saveFailed) o.tally.stuck({ id: t.id ?? "", name: "", reason: "Adobe could not save it" });
    if (t.state === "broken") o.tally.stuck({ id: t.id ?? "", name: "", reason: "Adobe marks the file itself as unusable" });
    if (t.state === "busy") o.tally.stuck({ id: t.id ?? "", name: "", reason: "Adobe is still working on it" });
  }
}
