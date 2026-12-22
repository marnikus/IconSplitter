// submit.mjs — Submit and its pop-ups: "Terms and conditions" (tick both, one at
// a time, then Continue) → perhaps a human check (the user answers it; the robot
// only waits) → "Submit N items" (select all, Submit). The last press happens
// only when that pop-up shows exactly the expected files, at most 100.

import { checkCancel, StopRun, until } from "./waits.mjs";

const AI_STOP = "Adobe asks “Does this set contain undeclared Generative AI images?” — nothing was sent. Check the “Created using generative AI tools” answer, then start again";

/**
 * Waits for a pop-up the robot can act on: another one than `last`, or the same
 * one again when a press had no effect for a while (every press here may be repeated).
 */
async function nextDialog(page, last, o) {
  const since = Date.now();
  const now = await until(page.dialog, (d) => d.step !== "loading" && d.busy !== true
    && (JSON.stringify(d) !== last || Date.now() - since >= o.againMs), o.dialogMs, o);
  if (now === null) throw new StopRun("page", "Adobe’s Submit window did not answer in time — nothing was sent");
  return now;
}

/** The human check belongs to the user: wait until it is gone. */
async function waitForHuman(page, o) {
  o.tally.phase("human");
  const now = await until(page.dialog, (d) => d.step !== "human" && d.step !== "loading", o.humanMs, o);
  if (now === null) throw new StopRun("human", "Adobe asked to verify that you are a human, and nobody answered in the browser window — nothing was sent");
  o.tally.phase("confirming");
}

async function agreeTerms(page, dialog, o) {
  o.tally.phase("terms");
  checkCancel(o);
  if (dialog.open > 0) await page.tickTerm();
  else if (dialog.can) await page.continueTerms();
}

/** One look at "Submit N items": the number of files ticked once they are the right ones, else null. */
async function chooseFiles(page, dialog, o) {
  o.tally.phase("confirming");
  if (dialog.aiWarning) {
    await page.closeDialog();
    throw new StopRun("ai-warning", AI_STOP);
  }
  o.dropped = dialog.faceIds;
  if (dialog.faceWarning) { await page.dropFaces(); return null; }
  if (dialog.on < dialog.total - dialog.faces) { await page.tickAllFinal(); return null; }
  return dialog.on; // 0 = every file here misses a model release
}

/** Walks the pop-ups up to the last one with the right files ticked; returns their number. */
async function walkDialogs(page, o) {
  let last = "";
  let opened = false;
  let deadline = Date.now() + o.dialogMs;
  while (Date.now() < deadline) {
    const dialog = await nextDialog(page, last, o);
    const text = JSON.stringify(dialog);
    if (text !== last && dialog.step !== "none") deadline = Date.now() + o.dialogMs;
    last = text;
    if (dialog.step === "none" && opened) throw new StopRun("page", "Adobe’s Submit window was closed before the end — nothing was sent");
    opened = opened || dialog.step !== "none";
    if (dialog.step === "human") { await waitForHuman(page, o); last = ""; deadline = Date.now() + o.dialogMs; }
    if (dialog.step === "terms") await agreeTerms(page, dialog, o);
    const on = dialog.step === "review" ? await chooseFiles(page, dialog, o) : null;
    if (on !== null) return on;
  }
  throw new StopRun("page", "Adobe’s Submit window did not come to an end — nothing was sent");
}

/**
 * Sends the ready files of the open page. `stop` = everything but the last press.
 * Answers how many files were ticked, and whether Adobe itself said they all went.
 */
export async function submitPage(page, count, stop, o) {
  o.tally.phase("submitting");
  o.dropped = [];
  const open = await until(page.read, (r) => r.submit.can && r.submit.count > 0, o.loadMs, o);
  if (open === null) throw new StopRun("not-allowed", `Adobe keeps its Submit button off although ${count} files are ready — open Adobe Stock to see what it asks for`);
  checkCancel(o);
  await page.submit();
  const on = await walkDialogs(page, o);
  if (stop || on === 0) { await page.closeDialog(); return { on, all: false, dropped: o.dropped }; }
  checkCancel(o);
  if (await page.sendFinal(on) === false) throw new StopRun("page", "the last Submit could not be pressed safely — nothing was sent");
  o.tally.handed(on);
  o.tally.phase("verifying");
  const end = await until(async () => ({ page: await page.read(), dialog: await page.dialog() }),
    (r) => r.page !== null && (r.page.path.includes("/review") || (r.dialog?.step === "none" && !r.page.loading)), o.sendMs, o);
  return { on, all: end !== null && (end.page.path.includes("/review") || end.page.sent), dropped: o.dropped };
}
