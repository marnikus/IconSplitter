// tabs.mjs — one tab in the robot's own window. Chrome brings the tabs of the last
// time back (that keeps the sign-in), so every start would add one more Adobe
// tab that looks the same: a person who signs in on an old one waits for nothing,
// because the robot looks at its own (seen live, 2026-12-22). A window that stayed
// open after a run keeps the robot's tab: the next run goes on in that one.

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/** Beside the profile's sign-in: the id Chrome gave the robot's tab. It is worth nothing after a restart of Chrome. */
const TAB_FILE = "iconsplitter-tab.txt";
const BLANK = new Set(["", "about:blank", "chrome://newtab/", "chrome://new-tab-page/"]);

/** An empty tab, or one of Adobe: what the robot itself leaves behind. Anything else in the window stays. */
function isLeftover(url, origin) {
  if (BLANK.has(url)) return true;
  try {
    const at = new URL(url);
    return at.origin === origin || at.hostname === "adobe.com" || at.hostname.endsWith(".adobe.com");
  } catch {
    return false;
  }
}

/** The robot's tab of the last run, when it is still there and still on Adobe; else null. */
async function keptTab(connection, file, origin) {
  let id = "";
  try { id = readFileSync(file, "utf8").trim(); } catch { return null; }
  const { targetInfos = [] } = await connection.send("Target.getTargets").catch(() => ({}));
  return targetInfos.find((t) => t.type === "page" && t.targetId === id && isLeftover(t.url, origin))?.targetId ?? null;
}

/** The tab to work in: the kept one, else a new one, which is remembered. */
export async function robotTab(connection, profileDir, origin) {
  const file = path.join(profileDir, TAB_FILE);
  const kept = await keptTab(connection, file, origin);
  if (kept !== null) return kept;
  const { targetId } = await connection.send("Target.createTarget", { url: "about:blank" });
  try { writeFileSync(file, targetId); } catch { /* the next run opens a new tab then */ }
  return targetId;
}

/**
 * Closes the tabs that came back. Never one of them: a pop-up of the sign-in (it
 * has an opener), and a tab another run drives (a Getty upload in the same Chrome).
 */
export async function closeOldTabs(connection, ownTargetId, origin) {
  const { targetInfos = [] } = await connection.send("Target.getTargets").catch(() => ({}));
  const free = (t) => t.type === "page" && t.targetId !== ownTargetId && t.openerId === undefined && t.attached !== true;
  const old = targetInfos.filter((t) => free(t) && isLeftover(t.url, origin));
  for (const tab of old) await connection.send("Target.closeTarget", { targetId: tab.targetId }).catch(() => null);
  return old.length;
}
