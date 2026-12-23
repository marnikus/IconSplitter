// declinereasons.ts — Adobe's numbers for "why was this file not accepted?", in
// short words (2026-12-23, from Adobe's own page code). The number is the same in
// every language of the site; a number not known here keeps Adobe's own words.

const NOT_ALLOWED = "Against Adobe’s rules";
const RIGHTS = "Intellectual property";
const RELEASE = "Release missing";

const SHORT: Readonly<Record<number, string>> = {
  2: "Look or commercial appeal", 4: RIGHTS, 6: NOT_ALLOWED, 8: "Too similar", 9: "Technical: quality",
  13: "Technical: file data", 15: "Technical: artifacts", 16: "Technical: out of focus", 17: "Technical: exposure",
  18: RELEASE, 19: RELEASE, 20: RELEASE, 21: "Not fit for editorial use", 22: RIGHTS, 23: "Technical: fonts", 24: "Technical: preview",
  30: RIGHTS, 31: NOT_ALLOWED, 32: RIGHTS, 34: NOT_ALLOWED, 35: RIGHTS, 37: "AI mark missing", 39: NOT_ALLOWED, 40: NOT_ALLOWED,
};

export function declineWords(why: { cause: number | null; label: string }): string {
  return (why.cause === null ? undefined : SHORT[why.cause]) ?? (why.label || "No reason given");
}
