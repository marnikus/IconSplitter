// prepare.mjs — makes the files of one page of tab New ready (green dot):
//   select all → AI box, category, "people or property" = No → visit each file
//   that is still red and shorten a title over 200 characters → select all once
//   more and check that Adobe kept every answer → save.
// Files made by hand among AI files get their own AI answer (aimarks.mjs).
// The last check is needed: a file without a category gets an automatic one from
// Adobe, and that answer can arrive after ours.

import { keepMarks, learnMarks } from "./aimarks.mjs";
import { answerAll, openFile, saveWork, usable } from "./answers.mjs";
import { ADOBE_TITLE_MAX, shortenTitle } from "./titles.mjs";
import { checkCancel, until, untilCalm } from "./waits.mjs";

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

/** Prepares the open page. Answers the ids that are ready now, and how many files the page holds. */
export async function preparePage(page, asked, o) {
  o.tally.phase("answers");
  const marks = await learnMarks(page, asked, o);
  const want = marks === null ? asked : { ...asked, ai: marks.ai };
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
  if (marks !== null) await keepMarks(page, marks, want, o);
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
