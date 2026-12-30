// leftover.mjs — 123RF's list "Upload unsuccessful" keeps files for hours, also those of an earlier upload (user, 2026-12-30:
// all 48 files were sent, and the run went on waiting for two vectors of that morning). They are no part of what this run brings
// to review: it takes them out of the list before anything counts or waits, and tells them apart at the end.

/** A name as both sides know it: 123RF shows it without the ending, a Random batch puts a number in front. */
export const stem = (name) => name.replace(/^\d{4}-/, "").replace(/\.(eps|jpe?g|svg|png|zip)$/i, "").toLowerCase();

/** What was uploaded after the last upload an earlier submit knew (`since`); null = not known, then every file may be of now. */
export const freshOf = ({ sent, since = null }) => (since === null ? null : new Set(sent.filter((file) => file.at > since).map((file) => stem(file.name))));

/**
 * 123RF's list without the files that are not of now. `o.old` = those of an earlier upload. A name that stands among the
 * ready files too is the first copy of one that was sent a second time: it says nothing about the new one, now or at a later look.
 */
export function ownQueue(queue, o) {
  if (queue === null) return null;
  const ready = new Set(queue.names.map(stem));
  for (const { name } of queue.refused) if (ready.has(stem(name))) o.copies.add(stem(name));
  const bad = queue.refused.filter((file) => !o.copies.has(stem(file.name))), isOld = (file) => o.fresh !== null && !o.fresh.has(stem(file.name));
  o.old = bad.filter(isOld);
  const refused = bad.filter((file) => !isOld(file));
  return { ...queue, refused, total: queue.total - (queue.refused.length - refused.length) };
}
