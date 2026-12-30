// creativeplugin.ts — the plugin in the user's own Chrome, as the local helper sees it (2026-12-30,
// docs/current/sor/stock-upload-creative-plugin.md): is it there, and where its files are for Chrome to load.

import { helperBase } from "../helperurl";
import { isRecord } from "../isrecord";
import { HELPER_DOWN, HELPER_OLD } from "./adobewebclient";

/** "old" = it still has the files of an earlier app: it renews itself in a moment. */
export type PluginState = "here" | "old" | "away";
export type PluginLook = { ok: true; state: PluginState; place: string } | { ok: false; reason: string };
/** Chrome's own page for plugins; a web page cannot open it. */
export const CHROME_PLUGINS = "chrome://extensions";

/** `wait`: gives a plugin that sleeps the time to wake up (its clock asks every half a minute). */
export async function lookAtPlugin(bridgeUrl: string, wait = false, signal?: AbortSignal): Promise<PluginLook> {
  try {
    const res = await fetch(`${helperBase(bridgeUrl)}/creative-web/plugin/status${wait ? "?wait=1" : ""}`, { signal });
    const raw: unknown = await res.json().catch(() => null);
    if (!res.ok || !isRecord(raw)) return { ok: false, reason: HELPER_OLD };
    return { ok: true, state: raw.state === "here" || raw.state === "old" ? raw.state : "away", place: typeof raw.folder === "string" ? raw.folder : "" };
  } catch {
    return { ok: false, reason: HELPER_DOWN };
  }
}

/** Why products cannot be made through it now; null = they can. */
export async function pluginRefusal(bridgeUrl: string, signal: AbortSignal): Promise<string | null> {
  const look = await lookAtPlugin(bridgeUrl, true, signal);
  if (!look.ok) return look.reason;
  return look.state === "here" ? null : "the plugin in your Chrome does not answer: open Chrome, and look at “Your own Chrome” in the stock panel → Creative Market";
}
