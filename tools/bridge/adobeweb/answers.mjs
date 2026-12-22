// answers.mjs — the answers every selected file gets (AI box, category, "people
// or property" = No), one file opened alone, and Save work. The presses repeat
// until Adobe's page itself shows the answer.

import { checkCancel, sleep, StopRun, until, untilCalm } from "./waits.mjs";

/** A file that can be answered: not still arriving, not broken. */
export const usable = (tile) => tile.state === "red" || tile.state === "ready";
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

const onlyThis = (index, id) => (r) => r.tiles[index]?.selected === true && r.tiles.filter((t) => t.selected).length === 1
  && r.panel !== null && r.panel.ids.length === 1 && (id === null || r.panel.ids[0] === id);

/** Opens one file alone; its panel, or null when Adobe never showed it. */
export async function openFile(page, index, id, o) {
  checkCancel(o);
  await page.selectOne(index);
  const alone = onlyThis(index, id);
  const r = await untilCalm(page.read, (now) => alone(now) && now.panel.category !== null, o.tileMs, o);
  return r?.panel ?? null;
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
