// folderwork.ts — what Generate SVG can do on 📁 Folders only (2026-12-28, docs/current/sor/svg-from-database.md): make and
// register drawings and pictures, show where a file lies. 🗄 Database has no folder for it. Its buttons are not there;
// a hotkey, or a click made while the list is changing, is answered with the reason and starts nothing.
import { useMemo, useRef } from "react";
import type { SvgActions, SvgCtx } from "./actions";
import { refusedOnDatabase } from "./world";

const FOLDER_ONLY = [
  "chooseRoot", "requestGenerate", "regenerateSelected", "confirmGenerate", "requestImageRegen", "confirmImageRegen", "retryImageUnknown",
  "setImageVersion", "registerExisting", "registerImages", "registerStyles", "setStyle", "openLocation",
] as const satisfies readonly (keyof SvgActions)[];
type FolderWork = Pick<SvgActions, (typeof FOLDER_ONLY)[number]>;

/** The same actions, each asking first where the app works; one identity per action, so no row is drawn again for it. */
export function useFolderWork(ctx: Pick<SvgCtx, "refs" | "say">, actions: FolderWork): FolderWork {
  const latest = useRef({ ctx, actions });
  latest.current = { ctx, actions };
  return useMemo(() => {
    const ask = (key: (typeof FOLDER_ONLY)[number]) => (...args: unknown[]) => {
      const { ctx: c, actions: own } = latest.current;
      if (!refusedOnDatabase(c.refs, c.say)) (own[key] as (...a: unknown[]) => void)(...args);
    };
    return Object.fromEntries(FOLDER_ONLY.map((key) => [key, ask(key)])) as unknown as FolderWork;
  }, []);
}
