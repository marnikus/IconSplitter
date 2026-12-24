// rowlabels.ts — the words a source is named by: its style and its status, in the list and in the small preview.
import { isReview, REVIEW_LABEL } from "../lib/svgmodel";
import { STYLE_ID_SEP } from "../lib/svgstyles";

export function styleLabel(id: string): string {
  const at = id.indexOf(STYLE_ID_SEP);
  return at < 0 ? "Base · line stroke" : id.slice(at + STYLE_ID_SEP.length).replace(/_/g, " ");
}

/** A generation or review status in words. */
export function statusLabel(value: string): string {
  if (isReview(value) && value !== "pending") return REVIEW_LABEL[value];
  return value.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}
