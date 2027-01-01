// useLibrarySource.ts — the SVG builder works from the library database (2026-12-18, actions/librarysource.ts). Once the
// start is over, the library is loaded from the database — also when the top bar's switch turns to Database later; back
// on Folders it is let go. Every change of the templates / artboards is sent to the database after a short pause.
//
// An icon saved to the database is asked for alone (2026-12-26; before, the whole list was: 3.7 MB for 1,700 icons), and
// the artboards that have it are drawn with it. A hidden builder asks once, when it is come back to (2026-12-25; user:
// "after changing or deleting icons it start rereading reloading icons from the DB again?").
import { useEffect, useRef } from "react";
import type { FinalArtboard } from "../lib/svgBuilder/artboards";
import type { BuilderIconAsset } from "../lib/svgBuilder/types";
import { onLibraryChanged, type LibraryNews } from "../library/approvalsync";
import { filesEdited } from "../library/filefollow";
import { beforeDatabaseSwitch } from "../library/switchdb";
import { useLibraryMode } from "../state/librarymode";
import { useUploadNames } from "../upload/uploadnamestore";
import type { BuilderActions } from "./actiontypes";
import type { BuilderModel } from "./model";

/** A pause after a template / artboard change before it is sent to the database (Database mode). */
const LIBRARY_PUSH_PAUSE_MS = 400;

/** `active`: the builder is the tab that is shown. */
export function useLibrarySource(model: BuilderModel, actions: BuilderActions, active: boolean): void {
  const mode = useLibraryMode();
  const ready = !model.booting, names = useUploadNames();
  useEffect(() => {
    if (!ready) return;
    if (mode === "database") actions.loadFromLibrary();
    else actions.leaveLibrary();
  }, [mode, ready, actions]);
  const live = model.libraryRepo !== null;
  useDatabaseNews(live, { assets: model.discovery?.assets ?? [], artboards: model.artboards, active }, actions);
  // before the app moves to another database, what is not sent yet goes to this one (library/switchdb.ts)
  useEffect(() => (live ? actions.joinFollower() : undefined), [live, actions]); // finished files follow their icons (2026-12-27, sheetfollower.ts)
  useEffect(() => (live ? beforeDatabaseSwitch(() => actions.pushLibraryLists()) : undefined), [live, actions]);
  useEffect(() => {
    if (!live) return undefined;
    const t = setTimeout(() => { void actions.pushLibraryLists(); }, LIBRARY_PUSH_PAUSE_MS);
    return () => clearTimeout(t);
  }, [live, actions, model.templates, model.artboards]);
  useEffect(() => { if (live) filesEdited(); }, [live, model.templates, model.artboards, names]); // whatever was changed, the finished files follow (editedsheets.ts)
}

interface Now { assets: readonly BuilderIconAsset[]; artboards: readonly FinalArtboard[]; active: boolean }

/** Icons that left, and the sheets that went with them, or came back. */
function followLeaving({ assets, artboards }: Now, news: Exclude<LibraryNews, "all">, actions: BuilderActions): void {
  const here = new Set([...assets.map((a) => a.id), ...artboards.flatMap((a) => a.placedIds)]), left = news.removed.filter((id) => here.has(id));
  const gone = news.sheets?.gone.map((s) => s.id) ?? [], back = news.sheets?.back ?? [];
  if (left.length + gone.length > 0) actions.dropAssets(left, gone);
  if (back.length > 0) actions.bringSheets(back);
}

/** An approval followed into the database (library/approvalsync.ts) shows here at once, or when the tab is come back to. */
function useDatabaseNews(live: boolean, now: Now, actions: BuilderActions): void {
  const latest = useRef(now), waiting = useRef(new Set<string>());
  latest.current = now;
  useEffect(() => {
    if (!live) return undefined;
    return onLibraryChanged((news) => {
      if (news === "all") { waiting.current.clear(); return actions.loadFromLibrary(); } // another database takes the app's templates at once
      followLeaving(latest.current, news, actions);
      if (news.saved.length === 0) return;
      if (latest.current.active) actions.loadLibraryIcons(news.saved);
      else for (const id of news.saved) waiting.current.add(id);
    });
  }, [live, actions]);
  useEffect(() => {
    if (!now.active || waiting.current.size === 0) return;
    const ids = [...waiting.current];
    waiting.current.clear();
    if (live) actions.loadLibraryIcons(ids);
  }, [now.active, live, actions]);
}
