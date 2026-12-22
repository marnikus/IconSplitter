// browser.mjs — the Adobe Stock run's browser: the shared launcher
// (../webdriver/browser.mjs) bound to this feature's own names and profile. The
// window is visible: the user signs in there once and can watch every step. The
// sign-in lives in a dedicated profile folder, never in the user's own browser.

import { homedir } from "node:os";
import path from "node:path";
import { connectBrowser, findBrowser } from "../webdriver/browser.mjs";
import { openCdp } from "../webdriver/cdp.mjs";
import { restoreSessionCookies, saveSessionCookies } from "../webdriver/cookies.mjs";
import { ADOBE_ORIGIN, cdpAdobePage } from "./page.mjs";

export const ADOBE_NAMING = Object.freeze({
  browserEnv: "ADOBE_WEB_BROWSER", cdpEnv: "ADOBE_WEB_CDP", tempPrefix: "adobe-profile-", retry: "start the Adobe run again",
});

/** The profile folder that keeps the Adobe sign-in between runs. */
export function adobeProfileDir(env = process.env) {
  const raw = typeof env.ADOBE_WEB_PROFILE === "string" ? env.ADOBE_WEB_PROFILE.trim() : "";
  return raw !== "" ? path.resolve(raw) : path.join(homedir(), ".iconsplitter", "adobe-stock-profile");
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

async function attachPage(connection) {
  const target = await connection.send("Target.createTarget", { url: "about:blank" });
  const attached = await connection.send("Target.attachToTarget", { targetId: target.targetId, flatten: true });
  // Unsaved changes make Adobe ask before leaving; the answer needs this domain on.
  await connection.send("Page.enable", {}, attached.sessionId);
  // A covered window must work like one in front: Chrome slows hidden pages down.
  await connection.send("Emulation.setFocusEmulationEnabled", { enabled: true }, attached.sessionId).catch(() => null);
  return attached.sessionId;
}

/** Launches (or attaches to) the browser and opens one page: `{ ok, page, keep, close, closed }`. */
export async function openAdobeBrowser(env = process.env) {
  const profileDir = adobeProfileDir(env);
  const headed = adobeHeaded(env);
  const browser = await connectBrowser({ naming: ADOBE_NAMING, headed, profileDir, env });
  if (!browser.ok) return browser;
  const connection = openCdp(browser.socket, { timeoutMs: 60_000 });
  try {
    await connection.ready;
    await restoreSessionCookies(connection, profileDir);
    const sessionId = await attachPage(connection);
    const page = cdpAdobePage(connection, sessionId, adobeOrigin(env));
    /** Keeps the sign-in even when the user closes the window by hand later. */
    const keep = () => saveSessionCookies(connection, profileDir).catch(() => null);
    const close = () => { void keep().finally(() => { connection.close(); browser.stop({ keepOpen: headed, force: !headed }); }); };
    // The tab itself may be closed while the browser stays: that page is gone too.
    let gone = false;
    connection.on("Target.detachedFromTarget", (params) => { if (params.sessionId === sessionId) gone = true; });
    return { ok: true, page, keep, close, closed: () => gone || connection.closed !== null };
  } catch (err) {
    connection.close();
    browser.stop({ force: true });
    return { ok: false, code: "browser", reason: `the browser could not be driven: ${String(err?.message ?? "").slice(0, 200)}` };
  }
}
