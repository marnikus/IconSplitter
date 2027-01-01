// FilesFollowLine.tsx — one quiet line above the lists of SVG to upload, Upload and the builder's artboards: how many icons
// and sheets have older files and are made again by themselves, with Stop and Go on (2026-12-27, filefollow.ts,
// docs/current/sor/library-sheets-follow.md).
import { useMemo } from "react";
import { problemsIn, type FileProblem } from "../lib/library/filelinks";
import { goOnFollowing, isFollowed, stopFollowing, useFileFollow } from "./filefollow";
import { useFileLinks } from "./filelinks";

/** "2 changed icons · 1 sheet with a changed icon" */
function whatWaits(waiting: readonly FileProblem[]): string {
  const sheets = waiting.filter((p) => p.link.kind === "sheet").length, icons = waiting.length - sheets;
  return [
    ...(icons > 0 ? [`${icons.toLocaleString("en-US")} changed icon${icons === 1 ? "" : "s"}`] : []),
    ...(sheets > 0 ? [`${sheets.toLocaleString("en-US")} sheet${sheets === 1 ? "" : "s"} with a changed icon`] : []),
  ].join(" · ");
}

export default function FilesFollowLine({ ids, problems }: { ids: string; problems: readonly FileProblem[] }) {
  const follow = useFileFollow(), waiting = problems.filter((p) => isFollowed(p, follow));
  if (waiting.length === 0) return null;
  const what = whatWaits(waiting), whose = waiting.length === 1 ? "its" : "their";
  return (
    <p className="file-links-quiet" data-testid={`${ids}-files-follow`} title="The finished SVG and EPS are made again from the current drawings at once; a large number of them whenever you do not use the mouse or the keyboard for a moment. Badges, texts, settings and names stay">
      {follow.stopped ? `⏸ ${what} — stopped, ${whose} files stay as they are` : `↻ ${what} — ${whose} files are made again by themselves`}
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
