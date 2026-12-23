// browser.mjs — the Shutterstock run's window: the shared one (../webdriver/stockwindow.mjs)
// bound to this feature's own names and page. The sign-in lives where Getty's and Adobe's
// do: one Chrome remembers every stock (user, 2026-12-22).

import { homedir } from "node:os";
import path from "node:path";
import { findBrowser, resolveProfileDir } from "../webdriver/browser.mjs";
import { gettyProfileDir, openStockWindow, stockOrigin } from "../webdriver/stockwindow.mjs";
import { cdpShutterPage, SHUTTER_ORIGIN } from "./page.mjs";

export const SHUTTER_NAMING = Object.freeze({
  browserEnv: "SHUTTER_WEB_BROWSER", cdpEnv: "SHUTTER_WEB_CDP", tempPrefix: "shutter-profile-", retry: "start the Shutterstock run again",
});

export const shutterHeaded = (env = process.env) => env.SHUTTER_WEB_HEADLESS !== "1";

export function shutterProfileDir(env = process.env) {
  return resolveProfileDir(env.SHUTTER_WEB_PROFILE) ?? gettyProfileDir(env, shutterHeaded(env)) ?? path.join(homedir(), ".iconsplitter", "shutterstock-profile");
}

/** `/health` block; never launches a browser. */
export function shutterWebHealth(env = process.env) {
  return {
    ready: true, browser: findBrowser(env, SHUTTER_NAMING).found ? "found" : "missing", headed: shutterHeaded(env), profile: shutterProfileDir(env),
  };
}

export function openShutterBrowser(env = process.env) {
  const origin = stockOrigin(env.SHUTTER_WEB_ORIGIN, SHUTTER_ORIGIN);
  return openStockWindow({
    naming: SHUTTER_NAMING, origin, host: "shutterstock.com", tabFile: "iconsplitter-shutterstock-tab.txt", headed: shutterHeaded(env), profileDir: shutterProfileDir(env),
    pageFor: (connection, sessionId) => cdpShutterPage(connection, sessionId, origin),
  }, env);
}
