// aimarks.mjs — Adobe's box "Created using generative AI tools" file by file
// (2026-12-23, user: "some files are uploaded without the mark created with AI,
// as it is done by hand"). `want.byHand` names the files made by hand; every
// other file, also one the app does not know, is declared as AI. Ticking the
// terms is a statement in the user's name, so both groups are read again after
// the save, each selected alone: "mixed" for all files together proves nothing.

import { answerAll, openFile, saveWork, usable } from "./answers.mjs";
import { checkCancel, StopRun, until, untilCalm } from "./waits.mjs";

/** Files Ctrl-clicked between two looks at the page. */
const AT_ONCE = 10;
const ROUNDS = 3;
/** Looks in a row that show no more right files than before: then Adobe does not follow the clicks. */
const IDLE = 5;
const NOT_KEPT = "Adobe did not keep the generative AI box for the files made by hand — nothing more was sent. Look at the box on Adobe, then start again";
const NOT_PICKED = "Adobe did not let the robot select the files made by hand on their own — nothing more was sent";
const NO_NAMES = "Adobe did not show the file names, so the files made by hand could not be told apart — nothing more was sent";

const stem = (name) => name.replace(/\.[^.]+$/, "").toLowerCase();
/** `0007-Apple.eps` → `0007-apple` and `apple`: as the app writes a name (rejectedfiles.stemKey), as it is and without an upload rank. `2027-…` may be either. */
export const nameKeys = (name) => [stem(String(name)), stem(String(name).replace(/^\d{4}-/, ""))];

/** The names Adobe writes in one line; a comma inside a name is not the end of it. */
export const splitNames = (text) => String(text).split(/(?<=\.[a-z0-9]{2,5}),\s+/i).filter((name) => name.trim() !== "");

/** Every file of the page with its place and name. Adobe lists ids and names of the selected files in the same order. */
async function filesOfPage(page, o) {
  const now = await untilCalm(page.read, (r) => r.panel !== null, o.fieldMs, o);
  const ids = now?.panel.ids ?? [];
  const names = splitNames(now?.panel.name ?? "");
  const known = new Map(ids.length === names.length ? ids.map((id, i) => [id, names[i]]) : []);
  const files = [];
  for (const [index, tile] of (now?.tiles ?? []).entries()) {
    if (!usable(tile)) continue;
    const name = known.get(tile.id) ?? (await openFile(page, index, tile.id, o))?.name ?? "";
    files.push({ index, id: tile.id ?? `#${index + 1}`, name });
  }
  return files;
}

/**
 * Which files of the open page were made by hand; null when one answer is right
 * for all. `ai` is that answer, or "keep" when the page holds both kinds.
 */
export async function learnMarks(page, want, o) {
  const asked = new Set(want.byHand ?? []);
  if (want.ai !== "yes" || asked.size === 0) return null;
  await answerAll(page, { ...want, ai: "keep" }, o); // everything selected: Adobe names all of them
  const files = await filesOfPage(page, o);
  if (files.length > 0 && files.every((f) => f.name === "")) throw new StopRun("page", NO_NAMES);
  const byHand = files.filter((f) => nameKeys(f.name).some((key) => asked.has(key)));
  const rest = files.filter((f) => !byHand.includes(f));
  return { byHand, rest, ai: byHand.length === 0 ? "yes" : rest.length === 0 ? "no" : "keep" };
}

/** Selects exactly these files: the first with a plain click, the others with Ctrl. It may take long, but never without getting nearer. */
async function pickOnly(page, files, o) {
  const places = new Set(files.map((f) => f.index));
  checkCancel(o);
  await page.selectOne(files[0].index);
  let left = Infinity;
  for (let idle = 0; idle < IDLE;) {
    const r = await untilCalm(page.read, (now) => now.panel !== null, o.tileMs, o);
    const wrong = (r?.tiles ?? []).flatMap((t, index) => (t.selected === places.has(index) ? [] : [index]));
    if (wrong.length === 0 && r?.panel.ids.length === files.length) return;
    idle = r !== null && wrong.length < left ? 0 : idle + 1;
    left = wrong.length;
    if (wrong.length > 0) await page.toggleFiles(wrong.slice(0, AT_ONCE));
  }
  throw new StopRun("page", NOT_PICKED);
}

/** Gives one group its answer; true when it did not have it yet. */
async function answerGroup(page, files, answer, o) {
  await pickOnly(page, files, o);
  let changed = false;
  let kept = 0;
  const done = await until(page.read, async (r) => {
    if (r.panel === null) return false;
    kept = r.panel.ai === answer && r.panel.ids.length === files.length ? kept + 1 : 0;
    if (kept === 0) { changed = true; await page.toggleAi(); }
    return kept >= 2;
  }, o.fieldMs, o);
  if (done === null) throw new StopRun("page", NOT_KEPT);
  return changed;
}

/** Answers both groups and saves, until a look at each of them finds nothing to change. */
export async function keepMarks(page, marks, want, o) {
  for (let round = 0; marks.ai === "keep"; round += 1) {
    if (round === ROUNDS) throw new StopRun("page", NOT_KEPT);
    o.tally.phase("answers");
    const hand = await answerGroup(page, marks.byHand, "no", o);
    const rest = await answerGroup(page, marks.rest, "yes", o);
    await answerAll(page, want, o); // everything selected again, and the other answers looked at once more
    if (!hand && !rest) break;
    await saveWork(page, o);
  }
  o.tally.hands(marks.byHand);
}
