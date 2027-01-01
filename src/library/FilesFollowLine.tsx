// FilesFollowLine.tsx — one quiet line above the lists of SVG to upload, Upload and the builder's artboards: how many icons
// and sheets have older files, or none yet, which are made by themselves, with Stop and Go on (2026-12-27, filefollow.ts,
// docs/current/sor/library-sheets-follow.md).
import { useMemo } from "react";
import { isEdited, isFirst, problemsIn, withEdited, type FileProblem } from "../lib/library/filelinks";
import { goOnFollowing, isFollowed, stopFollowing, useFileFollow } from "./filefollow";
import { useFileLinks } from "./filelinks";

const counted = (n: number, one: string, many: string): string[] => (n === 0 ? [] : [`${n.toLocaleString("en-US")} ${n === 1 ? one : many}`]);
/** "2 changed icons · 1 sheet with a changed icon · 1 changed sheet · 5 approved icons without files" */
function whatWaits(waiting: readonly FileProblem[]): string {
  const edited = waiting.filter(isEdited), own = edited.filter((p) => p.link.kind === "sheet").length, first = waiting.filter(isFirst).length;
  const sheets = waiting.filter((p) => p.link.kind === "sheet").length - own;
  return [...counted(waiting.length - sheets - first - edited.length, "changed icon", "changed icons"), ...counted(sheets, "sheet with a changed icon", "sheets with a changed icon"),
    ...counted(own, "changed sheet", "changed sheets"), ...counted(edited.length - own, "icon with another name or look", "icons with another name or look"),
    ...counted(first, "approved icon without files", "approved icons without files")].join(" · ");
}

export default function FilesFollowLine({ ids, problems }: { ids: string; problems: readonly FileProblem[] }) {
  const follow = useFileFollow(), edited = ids === "builder" ? follow.edited.filter((p) => p.link.kind === "sheet") : follow.edited;
  const waiting = withEdited(problems, edited).filter((p) => isFollowed(p, follow));
  if (waiting.length === 0) return null;
  const what = whatWaits(waiting), whose = waiting.length === 1 ? "its" : "their", made = waiting.every(isFirst) ? "made and saved" : "made again";
  return (
    <p className="file-links-quiet" data-testid={`${ids}-files-follow`} title="The finished SVG and EPS follow every change of an icon or an artboard at once; a large number of them whenever you do not use the mouse or the keyboard for a moment.">
      {follow.stopped ? `⏸ ${what} — stopped${waiting.every(isFirst) ? "" : `, ${whose} files stay as they are`}` : `↻ ${what} — ${whose} files are ${made} by themselves`}
      {follow.stopped
        ? <button type="button" className="svg-btn tiny" data-testid={`${ids}-files-follow-go`} onClick={goOnFollowing}>▶ Go on</button>
        : <button type="button" className="svg-btn tiny" data-testid={`${ids}-files-follow-stop`} onClick={stopFollowing}>Stop</button>}
    </p>
  );
}

/** The builder's own: it asks the database itself, and is about sheets alone. */
export function BuilderFilesFollow({ on }: { on: boolean }) {
  const known = useFileLinks(on), sheets = useMemo(() => (known === null ? [] : problemsIn(known.links).filter((p) => p.link.kind === "sheet")), [known]);
  return <FilesFollowLine ids="builder" problems={sheets} />;
}
