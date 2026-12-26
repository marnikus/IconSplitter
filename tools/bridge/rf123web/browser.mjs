// browser.mjs — the 123RF run's window: the shared one (../webdriver/stockwindow.mjs) bound
// to this feature's own names and page. The sign-in lives where the other stocks' do: one
// Chrome remembers every stock (user, 2026-12-22).

import { homedir } from "node:os";
import path from "node:path";
import { findBrowser, resolveProfileDir } from "../webdriver/browser.mjs";
import { gettyProfileDir, openStockWindow, stockOrigin } from "../webdriver/stockwindow.mjs";
import { cdpRf123Page, RF123_ORIGIN } from "./page.mjs";

export const RF123_NAMING = Object.freeze({
  browserEnv: "RF123_WEB_BROWSER", cdpEnv: "RF123_WEB_CDP", tempPrefix: "rf123-profile-", retry: "start the 123RF run again",
});

export const rf123Headed = (env = process.env) => env.RF123_WEB_HEADLESS !== "1";

export function rf123ProfileDir(env = process.env) {
  return resolveProfileDir(env.RF123_WEB_PROFILE) ?? gettyProfileDir(env, rf123Headed(env)) ?? path.join(homedir(), ".iconsplitter", "123rf-profile");
}

/** `/health` block; never launches a browser. */
export function rf123WebHealth(env = process.env) {
  return { ready: true, browser: findBrowser(env, RF123_NAMING).found ? "found" : "missing", headed: rf123Headed(env), profile: rf123ProfileDir(env) };
}

export function openRf123Browser(env = process.env) {
  const origin = stockOrigin(env.RF123_WEB_ORIGIN, RF123_ORIGIN);
  return openStockWindow({
    naming: RF123_NAMING, origin, host: "123rf.com", tabFile: "iconsplitter-123rf-tab.txt", headed: rf123Headed(env), profileDir: rf123ProfileDir(env),
    pageFor: (connection, sessionId) => cdpRf123Page(connection, sessionId, origin),
  }, env);
}
