// FileLinksList.tsx — the list behind "Show the list": each finished file that is not of the icon as it is now, how it looks
// and how the icon looks now, why, and its own buttons (2026-12-26, FileLinksBar.tsx). A long list is shown bit by bit.
import { useEffect, useState } from "react";
import { iconSvgs, packageFiles } from "../lib/library/client";
import { canOpen, canUpdate, isFirst, isOldSheet, reasonWords, type FileProblem } from "../lib/library/filelinks";
import { mapLimited } from "../lib/limiter";
import { seenAt } from "../lib/previewstroke";
import { svgDataUrl } from "../lib/svgvalidate";
import { useHistoryActions } from "../state/HistoryProvider";
import EditButton from "../ui/EditButton";
import { loadBridgeConfig } from "../upload/configstore";
import { removeFiles, updateFiles, useFileWork, type Say } from "./filework";
import { useFileFollow } from "./filefollow";

const AT_A_TIME = 50, PICTURE_PX = 56; // the height in index.css (.file-link-picture)
type Pictures = Readonly<Record<string, string>>;

/** Read once for each line that is shown; a line without one says so with an empty place. */
function usePictures(ids: string, read: (ids: string[]) => Promise<Pictures>): Pictures {
  const [has, setHas] = useState<Pictures>({});
  useEffect(() => {
    let live = true;
    const want = ids === "" ? [] : ids.split(" ");
    if (want.length > 0) void read(want).then((got) => { if (live) setHas((had) => ({ ...had, ...got })); });
    return () => { live = false; };
  }, [ids, read]);
  return has;
}

async function filePictures(ids: string[]): Promise<Pictures> {
  const got = await mapLimited(ids, 4, async (id) => { const f = await packageFiles(id, loadBridgeConfig().url); return [id, f.ok ? f.value.files?.svg ?? "" : ""] as const; });
  return Object.fromEntries(got);
}
async function iconPictures(ids: string[]): Promise<Pictures> {
  const got = await iconSvgs(ids, loadBridgeConfig().url);
  return got.ok ? Object.fromEntries(Object.entries(got.value.svgs).map(([id, svg]) => [id, seenAt(svg, PICTURE_PX)])) : {};
}

function Picture({ svg, alt }: { svg: string | undefined; alt: string }) {
  return svg === undefined || svg === "" ? <span className="file-link-picture" /> : <img className="file-link-picture" src={svgDataUrl(svg)} alt={alt} title={alt} decoding="async" />;
}

/** Where it is made: a sheet in the SVG builder, an icon in Generate SVG. An icon that is not in the database has no such place. */
function Edit({ p, link = false }: { p: FileProblem; link?: boolean }) {
  if (!canOpen(p)) return link ? <>{p.link.name}</> : null;
  return <EditButton testid={`file-link-${link ? "open" : "edit"}-${p.id}`} to={p.link.kind === "sheet" ? "svgBuilder" : "generateSvg"} ids={[p.id]} name={p.link.name} link={link} />;
}

function Line({ p, was, now, say }: { p: FileProblem; was: string | undefined; now: string | undefined; say: Say }) {
  const hist = useHistoryActions(), busy = useFileWork() !== null, why = useFileFollow().failed.get(p.id)?.reason;
  return (
    <li className="file-link" data-testid={`file-link-${p.id}`}>
      <Picture svg={was} alt="The finished file" />
      <span aria-hidden="true">{canUpdate(p) ? "→" : ""}</span>
      {canUpdate(p) ? <Picture svg={now} alt="The icon now" /> : <span className="file-link-picture none" />}
      <span className="file-link-words"><strong><Edit p={p} link /></strong> <span>{reasonWords(p)}{(isOldSheet(p) || canUpdate(p)) && why !== undefined ? ` (its files could not be made: ${why})` : ""}</span></span>
      {canUpdate(p) && <button type="button" className="svg-btn tiny" data-testid={`file-link-update-${p.id}`} disabled={busy} onClick={() => { void updateFiles([p.id], say); }}>{isFirst(p) ? "↻ Make" : "↻ Update"}</button>}
      <Edit p={p} />
      {!isFirst(p) && <button type="button" className="svg-btn tiny danger" data-testid={`file-link-remove-${p.id}`} disabled={busy}
        title="Takes these finished files out of the database (Undo brings them back). The icon and the files in your folders stay" onClick={() => { void removeFiles([p.id], { say, hist }); }}>🗑 Remove</button>}
    </li>
  );
}

export default function FileLinksList({ problems, say }: { problems: readonly FileProblem[]; say: Say }) {
  const [most, setMost] = useState(AT_A_TIME), shown = problems.slice(0, most);
  const was = usePictures(shown.filter((p) => !isFirst(p)).map((p) => p.id).join(" "), filePictures);
  const now = usePictures(shown.filter(canUpdate).map((p) => p.id).join(" "), iconPictures);
  return (
    <>
      <ul className="file-links-list" data-testid="file-links-list">
        {shown.map((p) => <Line key={p.id} p={p} was={was[p.id]} now={now[p.id]} say={say} />)}
      </ul>
      {problems.length > most && <button type="button" className="svg-btn tiny" data-testid="file-links-more" onClick={() => setMost(most + AT_A_TIME)}>Show {Math.min(AT_A_TIME, problems.length - most)} more of {problems.length - most}</button>}
    </>
  );
}
