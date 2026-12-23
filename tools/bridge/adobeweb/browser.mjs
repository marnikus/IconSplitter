// browser.mjs — the Adobe Stock run's browser: the shared launcher
// (../webdriver/browser.mjs) bound to this feature's own names and profile. The
// window is visible: the user signs in there once and can watch every step. The
// sign-in lives in the Getty run's profile folder when there is one (one Chrome
// for every stock), else in its own; never in the user's own browser.

import { homedir } from "node:os";
import path from "node:path";
import { connectBrowser, findBrowser, resolveProfileDir } from "../webdriver/browser.mjs";
import { openCdp } from "../webdriver/cdp.mjs";
import { restoreSessionCookies, saveSessionCookies } from "../webdriver/cookies.mjs";
import { ADOBE_ORIGIN, cdpAdobePage } from "./page.mjs";
import { closeOldTabs, robotTab } from "./tabs.mjs";

/** Tabs of the last time may come back a moment after the start: look once more then. */
const LATE_TABS_MS = 1500;

export const ADOBE_NAMING = Object.freeze({
  browserEnv: "ADOBE_WEB_BROWSER", cdpEnv: "ADOBE_WEB_CDP", tempPrefix: "adobe-profile-", retry: "start the Adobe run again",
});

/** Getty's named profile, shared only while both windows are visible: a hidden one shows no sign-in page. */
function gettyProfileDir(env) {
  return env.GETTY_WEB_HEADED === "1" && adobeHeaded(env) ? resolveProfileDir(env.GETTY_WEB_PROFILE) : null;
}

/**
 * The profile folder that keeps the Adobe sign-in between runs: the one named for
 * Adobe, else the one Getty already uses (user, 2026-12-22: "it should remember
 * all log-ins in one place"), else a folder of its own.
 */
export function adobeProfileDir(env = process.env) {
  return resolveProfileDir(env.ADOBE_WEB_PROFILE) ?? gettyProfileDir(env) ?? path.join(homedir(), ".iconsplitter", "adobe-stock-profile");
}

export function adobeHeaded(env = process.env) {
  return env.ADOBE_WEB_HEADLESS !== "1";
}

/** Adobe's site; a test may name a page on THIS machine instead, nothing else. */
export function adobeOrigin(env = process.env) {
  try {
    const url = new URL(String(env.ADOBE_WEB_ORIGIN ?? ""));
    return ["127.0.0.1", "localhost"].includes(url.hostname) ? url.origin : ADOBE_ORIGIN;
  } catch {
    return ADOBE_ORIGIN;
  }
}

/** `/health` block; never launches a browser. */
export function adobeWebHealth(env = process.env) {
  return {
    ready: true, browser: findBrowser(env, ADOBE_NAMING).found ? "found" : "missing", headed: adobeHeaded(env), profile: adobeProfileDir(env),
  };
}

async function attachPage(connection, targetId) {
  const attached = await connection.send("Target.attachToTarget", { targetId, flatten: true });
  // Unsaved changes make Adobe ask before leaving; the answer needs this domain on.
  await connection.send("Page.enable", {}, attached.sessionId);
  // A covered window must work like one in front: Chrome slows hidden pages down.
  await connection.send("Emulation.setFocusEmulationEnabled", { enabled: true }, attached.sessionId).catch(() => null);
  return attached.sessionId;
}

/** Only in a window this run opened itself: a window that was already open may hold the user's own work. */
async function tidyTabs(connection, targetId, origin) {
  const tidy = () => closeOldTabs(connection, targetId, origin).catch(() => 0);
  await tidy();
  setTimeout(() => { void tidy(); }, LATE_TABS_MS).unref();
}

/**
 * Brings the run's tab and its window in front of everything: the person must see
 * where Adobe asks. Windows lets a program come forward only while its window is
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

/** Launches (or attaches to) the browser and opens one page: `{ ok, page, front, keep, close, closed }`. */
export async function openAdobeBrowser(env = process.env) {
  const profileDir = adobeProfileDir(env);
  const headed = adobeHeaded(env);
  const browser = await connectBrowser({ naming: ADOBE_NAMING, headed, profileDir, env });
  if (!browser.ok) return browser;
  const connection = openCdp(browser.socket, { timeoutMs: 60_000 });
  try {
    await connection.ready;
    await restoreSessionCookies(connection, profileDir);
    const origin = adobeOrigin(env);
    const targetId = await robotTab(connection, profileDir, origin);
    const sessionId = await attachPage(connection, targetId);
    if (browser.launched === true) await tidyTabs(connection, targetId, origin);
    await connection.send("Page.bringToFront", {}, sessionId).catch(() => null);
    const page = cdpAdobePage(connection, sessionId, origin);
    const front = () => windowToFront(connection, targetId, sessionId).catch(() => null);
    /** Keeps the sign-in even when the user closes the window by hand later. */
    const keep = () => saveSessionCookies(connection, profileDir).catch(() => null);
    const close = () => { void keep().finally(() => { connection.close(); browser.stop({ keepOpen: headed, force: !headed }); }); };
    // The tab itself may be closed while the browser stays: that page is gone too.
    let gone = false;
    connection.on("Target.detachedFromTarget", (params) => { if (params.sessionId === sessionId) gone = true; });
    return { ok: true, page, front, keep, close, closed: () => gone || connection.closed !== null };
  } catch (err) {
    connection.close();
    browser.stop({ force: true });
    return { ok: false, code: "browser", reason: `the browser could not be driven: ${String(err?.message ?? "").slice(0, 200)}` };
  }
}
