// tabs.mjs — one tab in the robot's own window. Chrome brings the tabs of the last
// time back (that keeps the sign-in), so every start would add one more
// tab of the stock that looks the same: a person who signs in on an old one waits for nothing,
// because the robot looks at its own (seen live, 2026-12-22). A window that stayed
// open after a run keeps the robot's tab: the next run goes on in that one.
// `site` = { origin, host, tabFile }: the stock's page, its domain, where the tab's id is kept.

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const BLANK = new Set(["", "about:blank", "chrome://newtab/", "chrome://new-tab-page/"]);

/** An empty tab, or one of the stock: what the robot itself leaves behind. Anything else in the window stays. */
function isLeftover(url, site) {
  if (BLANK.has(url)) return true;
  try {
    const at = new URL(url);
    return at.origin === site.origin || at.hostname === site.host || at.hostname.endsWith(`.${site.host}`);
  } catch {
    return false;
  }
}

/** The robot's tab of the last run, when it is still there and still on the stock; else null. */
async function keptTab(connection, file, site) {
  let id = "";
  try { id = readFileSync(file, "utf8").trim(); } catch { return null; }
  const { targetInfos = [] } = await connection.send("Target.getTargets").catch(() => ({}));
  return targetInfos.find((t) => t.type === "page" && t.targetId === id && isLeftover(t.url, site))?.targetId ?? null;
}

/**
 * The tab to work in: the kept one, else a new one. Its id is kept beside the profile's
 * sign-in (`site.tabFile`); it is worth nothing after a restart of Chrome.
 */
export async function robotTab(connection, profileDir, site) {
  const file = path.join(profileDir, site.tabFile);
  const kept = await keptTab(connection, file, site);
  if (kept !== null) return kept;
  const { targetId } = await connection.send("Target.createTarget", { url: "about:blank" });
  try { writeFileSync(file, targetId); } catch { /* the next run opens a new tab then */ }
  return targetId;
}

/**
 * Closes the tabs that came back. Never one of them: a pop-up of the sign-in (it
 * has an opener), and a tab another run drives (a Getty upload in the same Chrome).
 */
export async function closeOldTabs(connection, ownTargetId, site) {
  const { targetInfos = [] } = await connection.send("Target.getTargets").catch(() => ({}));
  const free = (t) => t.type === "page" && t.targetId !== ownTargetId && t.openerId === undefined && t.attached !== true;
  const old = targetInfos.filter((t) => free(t) && isLeftover(t.url, site));
  for (const tab of old) await connection.send("Target.closeTarget", { targetId: tab.targetId }).catch(() => null);
  return old.length;
}
