// browser.mjs — the Creative Market run's window: the shared one (../webdriver/stockwindow.mjs)
// bound to this feature's own names and page. The sign-in lives where the stocks' do: one
// Chrome remembers every site (user, 2026-12-22).

import { homedir } from "node:os";
import path from "node:path";
import { findBrowser, resolveProfileDir } from "../webdriver/browser.mjs";
import { gettyProfileDir, openStockWindow, stockOrigin } from "../webdriver/stockwindow.mjs";
import { cdpCreativePage, CREATIVE_ORIGIN } from "./page.mjs";

export const CREATIVE_NAMING = Object.freeze({
  browserEnv: "CREATIVE_WEB_BROWSER", cdpEnv: "CREATIVE_WEB_CDP", tempPrefix: "creative-profile-", retry: "start the upload to Creative Market again",
});

export const creativeHeaded = (env = process.env) => env.CREATIVE_WEB_HEADLESS !== "1";

export function creativeProfileDir(env = process.env) {
  return resolveProfileDir(env.CREATIVE_WEB_PROFILE) ?? gettyProfileDir(env, creativeHeaded(env)) ?? path.join(homedir(), ".iconsplitter", "creative-market-profile");
}

/** `/health` block; never launches a browser. */
export function creativeWebHealth(env = process.env) {
  return { ready: true, browser: findBrowser(env, CREATIVE_NAMING).found ? "found" : "missing", headed: creativeHeaded(env), profile: creativeProfileDir(env) };
}

export function openCreativeBrowser(env = process.env) {
  const origin = stockOrigin(env.CREATIVE_WEB_ORIGIN, CREATIVE_ORIGIN);
  return openStockWindow({
    naming: CREATIVE_NAMING, origin, host: "creativemarket.com", tabFile: "iconsplitter-creative-market-tab.txt", headed: creativeHeaded(env), profileDir: creativeProfileDir(env),
    pageFor: (connection, sessionId) => cdpCreativePage(connection, sessionId, origin),
  }, env);
}
