// useEditAutosave.ts — "Save changes after edit" in edit mode (2026-11-30).
// With the Edit setting on, every finished change of the artwork (a released
// drag, a click of the pen, a cut, an undo …) is written to the SVG file at
// once, so an interrupted app loses nothing. Two halves:
//  - `useAutosave` (the editor): hands the artwork as it is now to the host
//    whenever it differs from what was last handed over, and says how it went;
//  - `useAutosaveSession` (the host, one per opened image): writes one text
//    after the other, keeps the editor on the text it OPENED (a write makes the
//    file be read again — that must not restart the session and drop its undo
//    history), and when the image is left records the whole session as ONE
//    step of the app's history: the text as opened → the text last written.

import { useEffect, useRef, useState } from "react";
import type { EditorState } from "../../lib/pathedit/gesture";
import { useEditSettings } from "../editsettings";

export type AutosaveStatus = "off" | "idle" | "saving" | "saved" | "failed";

export interface AutosaveArgs {
  st: EditorState | null;
  /** The file's text the session started from. */
  source: string;
  /** `source` is an earlier drawing, not what the file holds (editpast.ts): it is written too. */
  unsaved?: boolean;
  /** The artwork as it is now, as file text; null when it cannot be written. */
  text: () => string | null;
  /** The host's writer; absent = this editor cannot save by itself. */
  save?: (markup: string) => Promise<boolean>;
}

export interface Autosave {
  /** Can this editor save by itself (the checkbox is shown)? */
  offered: boolean;
  /** Is it doing so (offered and switched on)? */
  on: boolean;
  status: AutosaveStatus;
}

/** The editor's half: every finished change goes to `save`; a drag in progress is not one. */
export function useAutosave(a: AutosaveArgs): Autosave {
  const on = useEditSettings().autosave && a.save !== undefined;
  const [status, setStatus] = useState<AutosaveStatus>("idle");
  const latest = useRef(a);
  latest.current = a;
  const inFile = { source: a.source, text: a.unsaved === true ? null : a.source };
  const sent = useRef<{ source: string; text: string | null }>(inFile);
  if (sent.current.source !== a.source) sent.current = inFile;
  const model = a.st?.session.model ?? null;
  const resting = a.st !== null && a.st.drag === null;
  useEffect(() => {
    const { text, save } = latest.current;
    if (!on || !resting || save === undefined) return;
    const now = text();
    if (now === sent.current.text) return;
    if (now === null) { setStatus("failed"); return; }
    const mine = (sent.current = { source: sent.current.source, text: now });
    setStatus("saving");
    void save(now).then((ok) => {
      if (sent.current !== mine) return; // a newer change is on its way
      if (!ok) sent.current = { ...mine, text: null };
      setStatus(ok ? "saved" : "failed");
    });
  }, [on, resting, model]);
  return { offered: a.save !== undefined, on, status: on ? status : "off" };
}

export interface AutosaveIo {
  /** Writes the file; false when it could not be written. */
  write: (markup: string) => Promise<boolean>;
  /** Records the session as one step of the app's history. */
  record: (before: string, after: string) => void;
}

export interface AutosaveSession {
  /** The text the editor works on: the file as it is — once this session wrote, as it was OPENED. */
  source: string | null;
  autosave: (markup: string) => Promise<boolean>;
  /** Finish / save & go when this session autosaved: written here, recorded on leaving. Null = not this session's (the caller's own save). */
  save: (markup: string) => Promise<boolean> | null;
  /** Discard & go: the opened text is put back when this session wrote anything. */
  discard: () => Promise<boolean>;
}

interface Kept { opened: string | null; disk: string | null; used: boolean; chain: Promise<boolean>; io: AutosaveIo }

/** One text after the other; an unchanged one is not written again. */
function put(k: Kept, markup: string): Promise<boolean> {
  k.used = true;
  k.chain = k.chain.then(async () => {
    if (markup === k.disk) return true;
    const ok = await k.io.write(markup).catch(() => false);
    if (ok) k.disk = markup;
    return ok;
  });
  return k.chain;
}

/** The host's half, for ONE opened image (mount it keyed by the image). */
export function useAutosaveSession(svg: string | null | undefined, io: AutosaveIo): AutosaveSession {
  const kept = useRef<Kept>({ opened: null, disk: null, used: false, chain: Promise.resolve(true), io });
  const k = kept.current;
  k.io = io;
  if (!k.used && svg !== null && svg !== undefined) { k.opened = svg; k.disk = svg; }
  useEffect(() => () => {
    // the image is left: what this session wrote is one step of the app's history
    void k.chain.then(() => { if (k.used && k.opened !== null && k.disk !== null && k.disk !== k.opened) k.io.record(k.opened, k.disk); });
  }, [k]);
  return {
    source: k.used ? k.opened : svg ?? null,
    autosave: (markup) => put(k, markup),
    save: (markup) => (k.used ? put(k, markup) : null),
    discard: () => (k.used && k.opened !== null ? put(k, k.opened) : Promise.resolve(true)),
  };
}
