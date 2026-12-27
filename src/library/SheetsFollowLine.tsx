// SheetsFollowLine.tsx — one quiet line above the lists of SVG to upload, Upload and the builder's artboards: how many
// sheets have a changed icon and are made again by themselves, with Stop and Go on (2026-12-27, sheetfollow.ts,
// docs/current/sor/library-sheets-follow.md).
import { useMemo } from "react";
import { problemsIn, type FileProblem } from "../lib/library/filelinks";
import { useFileLinks } from "./filelinks";
import { goOnFollowing, isFollowed, stopFollowing, useSheetFollow } from "./sheetfollow";

export default function SheetsFollowLine({ ids, problems }: { ids: string; problems: readonly FileProblem[] }) {
  const follow = useSheetFollow(), n = problems.filter((p) => isFollowed(p, follow)).length;
  if (n === 0) return null;
  const what = `${n.toLocaleString("en-US")} sheet${n === 1 ? "" : "s"} with a changed icon`, whose = n === 1 ? "its" : "their";
  return (
    <p className="file-links-quiet" data-testid={`${ids}-sheets-follow`} title="The SVG and EPS are made again from the current drawings whenever you do not use the mouse or the keyboard for a moment. Badges, texts and names stay">
      {follow.stopped ? `⏸ ${what} — stopped, ${whose} files stay as they are` : `↻ ${what} — ${whose} files are made again by themselves`}
      {follow.stopped
        ? <button type="button" className="svg-btn tiny" data-testid={`${ids}-sheets-follow-go`} onClick={goOnFollowing}>▶ Go on</button>
        : <button type="button" className="svg-btn tiny" data-testid={`${ids}-sheets-follow-stop`} onClick={stopFollowing}>Stop</button>}
    </p>
  );
}

/** The builder's own: it asks the database itself. */
export function BuilderSheetsFollow({ on }: { on: boolean }) {
  const known = useFileLinks(on), problems = useMemo(() => (known === null ? [] : problemsIn(known.links)), [known]);
  return <SheetsFollowLine ids="builder" problems={problems} />;
}
