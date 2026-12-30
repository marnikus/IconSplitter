// creativeway.ts — where products are made as long as the user has not chosen it (user, 2026-12-30: "why it run new
// chrome with new profile instead of using my chrome with plugin?"): the plugin, as soon as it is there. It is kept then,
// so a Chrome that is closed later is a clear message, and not suddenly another window with its own sign-in.
import type { CreativeWay } from "../lib/stockupload/creativemarket";
import { lookAtPlugin, type PluginLook } from "../lib/stockupload/creativeplugin";
import { loadCreativeSettings, saveCreativeSettings } from "./creativesettings";

/** Keeps the plugin as the choice when it is there and nothing was chosen. */
export function takePlugin(look: PluginLook | null): void {
  const now = loadCreativeSettings();
  if (now.by === null && look?.ok === true && look.state !== "away") saveCreativeSettings({ ...now, by: "plugin" });
}

/** What was chosen, else the window. */
export const chosenWay = (): CreativeWay => loadCreativeSettings().by ?? "window";

/** The way a run goes: what was chosen, else what is there. */
export async function creativeWay(bridgeUrl: string, signal?: AbortSignal): Promise<CreativeWay> {
  if (loadCreativeSettings().by === null) takePlugin(await lookAtPlugin(bridgeUrl, false, signal));
  return chosenWay();
}
