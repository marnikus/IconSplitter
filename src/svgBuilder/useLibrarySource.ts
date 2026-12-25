// useLibrarySource.ts — the SVG builder works from the library database (2026-12-18, actions/librarysource.ts). Once the
// start is over, the library is loaded from the database — also when the top bar's switch turns to Database later; back
// on Folders it is let go. Every change of the templates / artboards is sent to the database after a short pause.
//
// Following the database's own changes costs a whole list (3.7 MB for 1,700 icons), so (2026-12-25; user: "after changing
// or deleting icons it start rereading reloading icons from the DB again?") a hidden builder loads once, when it is come
// back to, and a removed icon that already left the library (declineasset.ts) loads nothing.
import { useEffect, useRef } from "react";
import type { BuilderIconAsset } from "../lib/svgBuilder/types";
import { onLibraryChanged, type LibraryNews } from "../library/approvalsync";
import { beforeDatabaseSwitch } from "../library/switchdb";
import { useLibraryMode } from "../state/librarymode";
import type { BuilderActions } from "./actiontypes";
import type { BuilderModel } from "./model";

/** A pause after a template / artboard change before it is sent to the database (Database mode). */
const LIBRARY_PUSH_PAUSE_MS = 400;

/** `active`: the builder is the tab that is shown. */
export function useLibrarySource(model: BuilderModel, actions: BuilderActions, active: boolean): void {
  const mode = useLibraryMode();
  const ready = !model.booting;
  useEffect(() => {
    if (!ready) return;
    if (mode === "database") actions.loadFromLibrary();
    else actions.leaveLibrary();
  }, [mode, ready, actions]);
  const live = model.libraryRepo !== null;
  useDatabaseNews(live, { assets: model.discovery?.assets ?? [], active }, actions);
  // before the app moves to another database, what is not sent yet goes to this one (library/switchdb.ts)
  useEffect(() => (live ? beforeDatabaseSwitch(() => actions.pushLibraryLists()) : undefined), [live, actions]);
  useEffect(() => {
    if (!live) return undefined;
    const t = setTimeout(() => { void actions.pushLibraryLists(); }, LIBRARY_PUSH_PAUSE_MS);
    return () => clearTimeout(t);
  }, [live, actions, model.templates, model.artboards]);
}

interface Now { assets: readonly BuilderIconAsset[]; active: boolean }

/** Is the builder's list another one now? */
const concerns = (news: Exclude<LibraryNews, "all">, assets: Now["assets"]): boolean =>
  news.saved.length > 0 || news.removed.some((id) => assets.some((a) => a.id === id));

/** An approval followed into the database (library/approvalsync.ts) shows here at once, or when the tab is come back to. */
function useDatabaseNews(live: boolean, now: Now, actions: BuilderActions): void {
  const latest = useRef(now), waiting = useRef(false);
  latest.current = now;
  useEffect(() => {
    if (!live) return undefined;
    return onLibraryChanged((news) => {
      if (news !== "all" && !concerns(news, latest.current.assets)) return;
      waiting.current = news !== "all" && !latest.current.active; // another database takes the app's templates at once
      if (!waiting.current) actions.loadFromLibrary();
    });
  }, [live, actions]);
  useEffect(() => {
    if (!now.active || !waiting.current) return;
    waiting.current = false;
    if (live) actions.loadFromLibrary();
  }, [now.active, live, actions]);
}
