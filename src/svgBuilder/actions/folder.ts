// actions/folder.ts — the one picker and the one honest rescan path.
import { pickFolderFor } from "../../ui/pickroot";
import { retryCapture } from "../../ui/rootcapture";
import { scanBuilderRoot, type BuilderScanSetters } from "../scan";
import { rememberTabRoot, rescanTabRoot } from "../../state/tabroot";
import type { BuilderActionContext, BuilderActions } from "../actiontypes";
import { libraryMode, workFromFolder } from "../../state/librarymode";
import { leaveLibrary, loadFromLibrary } from "./librarysource";

export function folderActions(get: () => BuilderActionContext): Pick<BuilderActions, "openFolder" | "rescan"> {
  return {
    openFolder: () => { void open(get); },
    // Database mode (2026-12-18): "rescan" reads the database again — the folder is not the source
    rescan: () => { if (libraryMode() === "database") void loadFromLibrary(get); else void rescan(get()); },
  };
}

async function open(get: () => BuilderActionContext): Promise<void> {
  const ctx = get();
  try {
    const picked = await pickFolderFor(async (handle) => {
      await rememberTabRoot("builder", handle);
      ctx.setRoot(handle);
      if (libraryMode() === "database" && databaseIsEmpty(ctx)) { leaveLibrary(get); workFromFolder(handle.name); }
      if (libraryMode() === "database") return ctx.say("On 🗄 Database everything comes from the database — 📁 Folders is the switch for this folder");
      await scanBuilderRoot(ctx.scanRefs, handle, setters(ctx));
    });
    if (picked?.message) ctx.say(picked.message);
  } catch {
    ctx.say("Open folder failed — the picker or the folder may be unavailable", true);
  }
}

/** Nothing to show from the database: the opened folder is then the library (2026-12-22, user: "it not let me use folders"). */
const databaseIsEmpty = (ctx: BuilderActionContext): boolean => ctx.model.libraryRepo === null || (ctx.model.discovery?.assets.length ?? 0) === 0;

async function rescan(ctx: BuilderActionContext): Promise<void> {
  const root = ctx.model.root;
  if (root === null) return ctx.say("No folder is open — nothing to rescan", true);
  // never awaited (2026-11-26): the helper's path search may take long — the scan must not wait for it
  void retryCapture(root).then((captured) => { if (captured !== null) ctx.say(captured); }).catch(() => undefined);
  // the click is the one moment the browser may be asked to re-open a restored folder
  await rescanTabRoot(root, ctx.say, () => scanBuilderRoot(ctx.scanRefs, root, setters(ctx)));
}

function setters(ctx: BuilderActionContext): BuilderScanSetters {
  return { setRoot: ctx.setRoot, setDiscovery: ctx.setDiscovery, setBusy: ctx.setBusy, say: ctx.say, setIconMap: (iconMap) => ctx.dispatch({ iconMap }) };
}
