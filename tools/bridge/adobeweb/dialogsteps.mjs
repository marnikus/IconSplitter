// dialogsteps.mjs — the in-page steps of Adobe's Submit pop-ups: "Terms and
// conditions", the human check, and "Submit N items". They run inside the page
// with `pageKit` (steps.mjs). The human check is recognised FIRST and never
// answered: its Verify button carries the same handle as the last Submit.

/** Which pop-up is open, and what it says. */
export function readDialog(kit) {
  const has = (name) => kit.byT(name) !== null;
  if (has("captcha-close-button") || has("captcha-caption-continue")) return { step: "human" };
  if (has("continue-moderation-button")) {
    const boxes = kit.all("#tc-reviewed-guidelines, #tc-understand-guidelines");
    return { step: "terms", open: boxes.filter((b) => b.checked !== true).length, boxes: boxes.length, can: kit.usable(kit.byT("continue-moderation-button")) };
  }
  const boxes = kit.all('[data-t="content-moderation-review-thumbnail-checkbox"]');
  if (boxes.length > 0) {
    const faces = kit.all("img.submission-thumbnail.missing-release");
    return {
      step: "review", total: boxes.length, on: boxes.filter((b) => b.checked).length,
      aiWarning: has("image-moderation-gentech-warning-label"), faceWarning: has("image-moderation-missing-release-label"),
      faceIds: faces.map(kit.idOf).filter((id) => id !== null), faces: faces.length,
      busy: kit.q(".modal--submission .strong-white-overlay") !== null, canSend: kit.usable(kit.byT("send-moderation-button")),
    };
  }
  return { step: kit.q('.modal--submission[role="dialog"]') === null ? "none" : "loading" };
}

/**
 * Ticks ONE of the two statements per call: Adobe keeps both ticks in one value,
 * so two presses in the same moment would lose the first.
 */
export function tickTerm(kit) {
  const open = kit.all("#tc-reviewed-guidelines, #tc-understand-guidelines").find((b) => b.checked !== true);
  if (open === undefined) return false;
  open.click();
  return true;
}

export function pressContinue(kit) {
  const button = kit.byT("continue-moderation-button");
  if (!kit.usable(button)) return false;
  button.click();
  return true;
}

/** "Select all" in the last pop-up: the only box there without a handle of its own; without it, one file per call. */
export function tickAllFinal(kit) {
  const boxes = kit.all('.modal--submission input[type="checkbox"]');
  const box = boxes.find((b) => b.getAttribute("data-t") === null) ?? boxes.find((b) => b.checked !== true);
  if (box === undefined || box.checked === true) return false;
  box.click();
  return true;
}

/** Adobe's own "Deselect from submission" for the files that miss a model release. */
export function dropFaces(kit) {
  const button = kit.byT("image-moderation-review-deselect-button");
  if (!kit.usable(button)) return false;
  button.click();
  return true;
}

/** The last Submit. Checks once more, in the same moment, that this is that pop-up with exactly `count` files ticked. */
export function pressFinal(kit, count) {
  const human = kit.byT("captcha-close-button") !== null || kit.byT("captcha-caption-continue") !== null;
  const on = kit.all('[data-t="content-moderation-review-thumbnail-checkbox"]').filter((b) => b.checked).length;
  const button = kit.byT("send-moderation-button");
  if (human || on !== count || on < 1 || on > 100 || !kit.usable(button)) return false;
  button.click();
  return true;
}

export function closeDialog(kit) {
  const button = kit.q(".modal--submission .modal__close");
  if (button === null) return false;
  button.click();
  return true;
}
