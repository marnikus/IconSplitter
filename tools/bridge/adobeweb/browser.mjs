// browser.mjs — the Adobe Stock run's window: the shared one (../webdriver/stockwindow.mjs)
// bound to this feature's own names, page and profile.

import { homedir } from "node:os";
import path from "node:path";
import { findBrowser, resolveProfileDir } from "../webdriver/browser.mjs";
import { gettyProfileDir, openStockWindow, stockOrigin } from "../webdriver/stockwindow.mjs";
import { ADOBE_ORIGIN, cdpAdobePage } from "./page.mjs";

export const ADOBE_NAMING = Object.freeze({
  browserEnv: "ADOBE_WEB_BROWSER", cdpEnv: "ADOBE_WEB_CDP", tempPrefix: "adobe-profile-", retry: "start the Adobe run again",
});

/**
 * The profile folder that keeps the Adobe sign-in between runs: the one named for
 * Adobe, else the one Getty already uses (user, 2026-12-22: "it should remember
 * all log-ins in one place"), else a folder of its own.
 */
export function adobeProfileDir(env = process.env) {
  return resolveProfileDir(env.ADOBE_WEB_PROFILE) ?? gettyProfileDir(env, adobeHeaded(env)) ?? path.join(homedir(), ".iconsplitter", "adobe-stock-profile");
}

export function adobeHeaded(env = process.env) {
  return env.ADOBE_WEB_HEADLESS !== "1";
}

export const adobeOrigin = (env = process.env) => stockOrigin(env.ADOBE_WEB_ORIGIN, ADOBE_ORIGIN);

/** `/health` block; never launches a browser. */
export function adobeWebHealth(env = process.env) {
  return {
    ready: true, browser: findBrowser(env, ADOBE_NAMING).found ? "found" : "missing", headed: adobeHeaded(env), profile: adobeProfileDir(env),
  };
}

/** Opens the run's page: `{ ok, page, front, keep, close, closed }`. */
export function openAdobeBrowser(env = process.env) {
  const origin = adobeOrigin(env);
  return openStockWindow({
    naming: ADOBE_NAMING, origin, host: "adobe.com", tabFile: "iconsplitter-tab.txt", headed: adobeHeaded(env), profileDir: adobeProfileDir(env),
    pageFor: (connection, sessionId) => cdpAdobePage(connection, sessionId, origin),
  }, env);
}
