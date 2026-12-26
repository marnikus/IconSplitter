// stocklogin.mjs — signs in to the stock sites in a NORMAL Chrome (stock_login.bat).
// A site may refuse a sign-in in a browser a program can drive, and the app's own
// window is one. So the user signs in by hand in an ordinary window on the same
// profile folder, closes it, and the app opens that profile afterwards (user,
// 2026-12-22). Nothing here drives a website or hides that the app's window is driven.
//
// Chrome forgets logins that last "as long as the browser" when its window is closed
// with X, unless the profile is set to "Continue where you left off". That one setting
// is switched on first, through Chrome itself, with no website reachable meanwhile.

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connectBrowser, findBrowser, profileLocks } from "./webdriver/browser.mjs";
import { openCdp } from "./webdriver/cdp.mjs";

export const STOCK_PAGES = Object.freeze([
  "https://contributor.stock.adobe.com", "https://esp.gettyimages.com/contribute", "https://submit.shutterstock.com",
  "https://www.123rf.com/contributor/manage-content?tab=draft", "https://creativemarket.com/account/dashboard/products",
]);
const HEALTH = "http://127.0.0.1:47391/health";
const NAMING = Object.freeze({ browserEnv: "GETTY_WEB_BROWSER", cdpEnv: "STOCK_LOGIN_CDP", tempPrefix: "stock-login-", retry: "start stock_login.bat again" });
const KEEP = `(async () => {
  const api = globalThis.chrome?.settingsPrivate;
  if (!api) return false;
  await api.setPref("session.restore_on_startup", 1);
  return (await api.getPref("session.restore_on_startup")).value === 1;
})()`;

const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** A normal Chrome on the stock profile: nothing that lets a program drive it. */
export function loginArgs(profileDir, pages = STOCK_PAGES) {
  return [`--user-data-dir=${profileDir}`, "--no-first-run", "--no-default-browser-check", ...pages];
}

/** The folder the running helper signs in with, or null when it does not answer. */
async function askHelper() {
  try {
    const health = await (await fetch(HEALTH, { signal: AbortSignal.timeout(3000) })).json();
    return typeof health?.adobeWeb?.profile === "string" ? health.adobeWeb.profile : null;
  } catch {
    return null;
  }
}

/** The folder named here, else the one the running helper uses, else the usual one. */
export async function loginProfile(argv, env = process.env, ask = askHelper) {
  const at = argv.indexOf("--getty-profile");
  const named = at >= 0 ? argv[at + 1] : undefined;
  if (typeof named === "string" && named.trim() !== "") return path.resolve(named.trim());
  return path.resolve(await ask() ?? path.join(env.LOCALAPPDATA ?? "", "IconSplitter", "getty-profile"));
}

/** The launcher's arguments without the tabs of the last time and without any network. */
export function quietArgs(args) {
  const rest = args.filter((arg) => arg !== "--restore-last-session");
  return [...rest.slice(0, -1), "--host-resolver-rules=MAP * ~NOTFOUND", ...rest.slice(-1)];
}

/** Whether Chrome keeps browser-lifetime logins of this profile when its window is closed. */
export function keepsLogins(profileDir) {
  return ["Secure Preferences", "Preferences"].some((name) => {
    try {
      return JSON.parse(readFileSync(path.join(profileDir, "Default", name), "utf8"))?.session?.restore_on_startup === 1;
    } catch {
      return false;
    }
  });
}

/** Switches the setting on in Chrome's own settings page; false when that page did not take it. */
async function switchOn(connection) {
  await connection.ready;
  const { targetId } = await connection.send("Target.createTarget", { url: "chrome://settings/onStartup" });
  const { sessionId } = await connection.send("Target.attachToTarget", { targetId, flatten: true });
  let on = false;
  for (let i = 0; i < 25 && !on; i += 1) {
    await pause(200); // the page brings its settings interface a moment after it opens
    const read = await connection.send("Runtime.evaluate", { expression: KEEP, awaitPromise: true, returnByValue: true }, sessionId).catch(() => null);
    on = read?.result?.value === true;
  }
  await connection.send("Target.closeTarget", { targetId }).catch(() => null);
  return on;
}

async function untilFree(profileDir, tries = Infinity) {
  for (let i = 0; i < tries && profileLocks(profileDir).length > 0; i += 1) await pause(300);
  return profileLocks(profileDir).length === 0;
}

export async function keepLogins(profileDir, env = process.env) {
  const spawnFn = (file, args, options) => spawn(file, quietArgs(args), options);
  const browser = await connectBrowser({ naming: NAMING, headed: false, profileDir, env, spawnFn });
  if (!browser.ok) return false;
  const connection = openCdp(browser.socket);
  const on = await switchOn(connection).catch(() => false);
  connection.close();
  browser.stop({ force: true });
  await untilFree(profileDir, 40);
  return on && keepsLogins(profileDir);
}

/** Opens the window and waits until the user has closed it. */
async function signIn(browserPath, profileDir) {
  const window = spawn(browserPath, loginArgs(profileDir), { stdio: "ignore" });
  await new Promise((resolve, reject) => { window.once("exit", resolve); window.once("error", reject); });
  await untilFree(profileDir);
}

async function main() {
  const browser = findBrowser(process.env, NAMING);
  if (!browser.found) { console.log(`[ERROR] ${browser.fix}`); return 1; }
  const profileDir = await loginProfile(process.argv.slice(2));
  console.log(`Stock profile: ${profileDir}`);
  if (profileLocks(profileDir).length > 0) {
    console.log("\nThis profile is still open in a Chrome window (the app's, or one of yours).");
    console.log("Close that window. Your everyday Chrome can stay open. Waiting...");
    await untilFree(profileDir);
  }
  if (!keepsLogins(profileDir) && !await keepLogins(profileDir)) {
    console.log("\n[NOTE] Chrome's setting \"Continue where you left off\" could not be switched on. Set it yourself in this");
    console.log("       window (Settings > On startup), or Chrome may forget the logins when you close it.");
  }
  console.log("\nA normal Chrome window opens now.");
  console.log("  1. Sign in to every stock you use. Tick \"Stay signed in\" where a site offers it.");
  console.log("  2. Close that window with X. Then go on in the app.\n");
  await signIn(browser.path, profileDir);
  console.log("Closed. The app uses these logins from now on: start Adobe or Getty there.");
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
