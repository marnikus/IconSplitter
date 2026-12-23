// stockwindow.mjs — the browser window of a run on a stock's website: the shared
// launcher (browser.mjs) plus one tab of its own. The window is visible: the user
// signs in there once and can watch every step. The sign-in lives in the Getty run's
// profile folder when there is one (one Chrome for every stock), else in the
// feature's own; never in the user's own browser.
//   site = { naming, origin, host, tabFile, headed, profileDir, pageFor(connection, sessionId) }

import { connectBrowser, resolveProfileDir } from "./browser.mjs";
import { openCdp } from "./cdp.mjs";
import { restoreSessionCookies, saveSessionCookies } from "./cookies.mjs";
import { closeOldTabs, robotTab } from "./tabs.mjs";

/** Tabs of the last time may come back a moment after the start: look once more then. */
const LATE_TABS_MS = 1500;

/** Getty's named profile, shared only while both windows are visible: a hidden one shows no sign-in page. */
export function gettyProfileDir(env, headed) {
  return env.GETTY_WEB_HEADED === "1" && headed ? resolveProfileDir(env.GETTY_WEB_PROFILE) : null;
}

/** The stock's own site; a test may name a page on THIS machine instead, nothing else. */
export function stockOrigin(asked, real) {
  try {
    const url = new URL(String(asked ?? ""));
    return ["127.0.0.1", "localhost"].includes(url.hostname) ? url.origin : real;
  } catch {
    return real;
  }
}

async function attachPage(connection, targetId) {
  const attached = await connection.send("Target.attachToTarget", { targetId, flatten: true });
  // Unsaved changes make a site ask before leaving; the answer needs this domain on.
  await connection.send("Page.enable", {}, attached.sessionId);
  // A covered window must work like one in front: Chrome slows hidden pages down.
  await connection.send("Emulation.setFocusEmulationEnabled", { enabled: true }, attached.sessionId).catch(() => null);
  return attached.sessionId;
}

/** Only in a window this run opened itself: a window that was already open may hold the user's own work. */
async function tidyTabs(connection, targetId, site) {
  const tidy = () => closeOldTabs(connection, targetId, site).catch(() => 0);
  await tidy();
  setTimeout(() => { void tidy(); }, LATE_TABS_MS).unref();
}

/**
 * Brings the run's tab and its window in front of everything: the person must see
 * where the site asks. Windows lets a program come forward only while its window is
 * being restored (tried 2026-12-23), so it is put away for a moment first. From
 * there it only comes back as a normal window; a maximized one is made so again.
 */
async function windowToFront(connection, targetId, sessionId) {
  const { windowId, bounds } = await connection.send("Browser.getWindowForTarget", { targetId });
  const state = (windowState) => connection.send("Browser.setWindowBounds", { windowId, bounds: { windowState } });
  await state("minimized").catch(() => null);
  await state("normal");
  if (bounds?.windowState === "maximized") await state("maximized").catch(() => null);
  await connection.send("Page.bringToFront", {}, sessionId);
}

/** The run's hold on its tab: `{ ok, page, front, keep, close, closed }`. */
async function holdTab(connection, browser, site) {
  await connection.ready;
  await restoreSessionCookies(connection, site.profileDir);
  const targetId = await robotTab(connection, site.profileDir, site);
  const sessionId = await attachPage(connection, targetId);
  if (browser.launched === true) await tidyTabs(connection, targetId, site);
  await connection.send("Page.bringToFront", {}, sessionId).catch(() => null);
  const page = site.pageFor(connection, sessionId);
  const front = () => windowToFront(connection, targetId, sessionId).catch(() => null);
  /** Keeps the sign-in even when the user closes the window by hand later. */
  const keep = () => saveSessionCookies(connection, site.profileDir).catch(() => null);
  const close = () => { void keep().finally(() => { connection.close(); browser.stop({ keepOpen: site.headed, force: !site.headed }); }); };
  // The tab itself may be closed while the browser stays: that page is gone too.
  let gone = false;
  connection.on("Target.detachedFromTarget", (params) => { if (params.sessionId === sessionId) gone = true; });
  return { ok: true, page, front, keep, close, closed: () => gone || connection.closed !== null };
}

/** Launches (or attaches to) the browser and opens the run's page, or says why it could not. */
export async function openStockWindow(site, env = process.env) {
  const browser = await connectBrowser({ naming: site.naming, headed: site.headed, profileDir: site.profileDir, env });
  if (!browser.ok) return browser;
  const connection = openCdp(browser.socket, { timeoutMs: 60_000 });
  try {
    return await holdTab(connection, browser, site);
  } catch (err) {
    connection.close();
    browser.stop({ force: true });
    return { ok: false, code: "browser", reason: `the browser could not be driven: ${String(err?.message ?? "").slice(0, 200)}` };
  }
}
