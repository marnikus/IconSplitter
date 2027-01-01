// FileLinksBar.tsx — above the lists of SVG to upload and Upload: finished files that are not of the icon as it is now, and
// what can be done about them (2026-12-26, docs/current/sor/library-file-links.md; user: "automatically ask me remove them
// now or update to a newest"). Older ones are made again by themselves since 2026-12-28 (filefollow.ts): it asks about the
// rest. It comes by itself; "Not now" leaves one quiet line until something new is found.
// Database mode only: on Folders the rows say it themselves (Stale). An icon the database does not have is not looked for in
// a folder (2026-12-28): approve it on 📁 Folders, and its files are linked.
import { useMemo, useState } from "react";
import { asksFor, canUpdate, groupWords, isFirst, problemsIn, type FileProblem } from "../lib/library/filelinks";
import { useHistoryActions } from "../state/HistoryProvider";
import FileLinksList from "./FileLinksList";
import { allPutOff, putOff, useFileLinks, useNotNow, type KnownFileLinks } from "./filelinks";
import { removeFiles, stopFileWork, updateFiles, useFileWork, type Say } from "./filework";
import { isFollowed, useFileFollow } from "./filefollow";
import FilesFollowLine from "./FilesFollowLine";

interface Props { on: boolean; /** Starts the test ids: "upload", "stock". */ ids: string; say: Say }
const idsOf = (problems: readonly FileProblem[]): string[] => problems.map((p) => p.id);

export default function FileLinksBar({ on, ids, say }: Props) {
  const known = useFileLinks(on), [open, setOpen] = useState(false);
  const all = useMemo(() => (known === null ? [] : problemsIn(known.links)), [known]), follow = useFileFollow();
  const problems = useMemo(() => all.filter((p) => !isFollowed(p, follow)), [all, follow]); // what is made again by itself is no question
  useNotNow();
  if (known === null) return null;
  const asking = problems.filter(asksFor);
  const line = <FilesFollowLine ids={ids} problems={all} />;
  if (asking.length === 0 || allPutOff(asking)) return <>{line}<Quiet ids={ids} known={known} asking={asking} waiting={all.length > problems.length} /></>;
  return (
    <>{line}<section className="file-links" data-testid={`${ids}-links`} aria-label="Finished files that are not of the current icons">
      <div className="file-links-head">
        <p className="file-links-text">⚠ <strong>{asking.every(isFirst) ? "No SVG and EPS could be made of:" : "Finished files in the database that are not of the icon as it is now:"}</strong> {groupWords(asking).join(" · ")}</p>
        <Buttons ids={ids} asking={asking} open={open} setOpen={setOpen} say={say} />
      </div>
      {open && <FileLinksList problems={problems} say={say} />}
    </section></>
  );
}

function Buttons({ ids, asking, open, setOpen, say }: { ids: string; asking: FileProblem[]; open: boolean; setOpen: (open: boolean) => void; say: Say }) {
  const work = useFileWork(), hist = useHistoryActions(), update = asking.filter(canUpdate), gone = asking.filter((p) => p.kind === "declined");
  if (work !== null) {
    return (
      <div className="file-links-buttons">
        <span data-testid={`${ids}-links-progress`}>Updating {Math.min(work.done + 1, work.total)} of {work.total}…</span>
        <button type="button" className="svg-btn" data-testid={`${ids}-links-stop`} onClick={stopFileWork}>Stop</button>
      </div>
    );
  }
  return (
    <div className="file-links-buttons">
      {update.length > 0 && <button type="button" className="svg-btn primary" data-testid={`${ids}-links-update`} onClick={() => { void updateFiles(idsOf(update), say); }}
        title="Makes the SVG and EPS again from the icon as it is now. Badges, title, keywords, file name, settings and upload history stay. No AI request is made; the files in your folders are not touched">
        {update.every(isFirst) ? `↻ Make the files of ${update.length}` : `↻ Update ${update.length} to the newest`}</button>}
      {gone.length > 0 && <button type="button" className="svg-btn danger" data-testid={`${ids}-links-remove`} onClick={() => { void removeFiles(idsOf(gone), { say, hist }); }}
        title="Takes the finished files of declined icons out of the database. The files in your folders stay. Undo brings them back">
        🗑 Remove {gone.length} from the database</button>}
      <button type="button" className="svg-btn" data-testid={`${ids}-links-show`} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide the list" : "Show the list"}</button>
      <button type="button" className="svg-btn ghost" data-testid={`${ids}-links-later`} title="Asks again when something new is found" onClick={() => putOff(asking)}>Not now</button>
    </div>
  );
}

const files = (n: number): string => `${n.toLocaleString("en-US")} finished file${n === 1 ? "" : "s"}`;

/** Everything is as it should be, or was put off. */
function Quiet({ ids, known, asking, waiting }: { ids: string; known: KnownFileLinks; asking: readonly FileProblem[]; waiting: boolean }) {
  if (asking.length === 0 && (waiting || known.current === 0)) return null;
  return (
    <p className="file-links-quiet" data-testid={`${ids}-links-quiet`}>
      {asking.length === 0 ? `✓ All ${files(known.current)} are of the current icons` : `${files(asking.length)} ${asking.length === 1 ? "is not of the current icon" : "are not of the current icons"}`}
      {asking.length > 0 && <button type="button" className="svg-btn tiny" data-testid={`${ids}-links-again`} onClick={() => putOff([])}>Show</button>}
    </p>
  );
}
