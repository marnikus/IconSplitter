// @vitest-environment node
// stock_login.bat: the user signs in to the stocks in a NORMAL Chrome (a site may
// refuse a remote-controlled one), closes it, and the app then opens the same profile.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { STOCK_PAGES, keepLogins, keepsLogins, loginArgs, loginProfile, quietArgs } from "../tools/bridge/stocklogin.mjs";
import { findBrowser, launchBrowser } from "../tools/bridge/webdriver/browser.mjs";

const NAMING = { browserEnv: "X_BROWSER", cdpEnv: "X_CDP", tempPrefix: "x-", retry: "start again" };
const dirs: string[] = [];
const temp = () => { const dir = mkdtempSync(path.join(tmpdir(), "stock-login-")); dirs.push(dir); return dir; };
afterAll(() => { for (const dir of dirs) try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* the system clears its temp folder */ } });

describe("the sign-in window", () => {
  it("is a normal Chrome: the stock profile, the stock pages, no remote control", () => {
    const args = loginArgs("C:/p");
    expect(args).toContain("--user-data-dir=C:/p");
    expect(args.slice(-STOCK_PAGES.length)).toEqual([...STOCK_PAGES]);
    expect(args.join(" ")).not.toMatch(/remote|headless|automation|disable-/);
    expect(STOCK_PAGES.every((page: string) => page.startsWith("https://"))).toBe(true);
  });

  it("opens the folder the app uses: the named one, else the running helper's, else the usual one", async () => {
    const none = async () => null;
    expect(await loginProfile(["--getty-profile", "C:/mine"], {}, async () => "C:/helper")).toBe(path.resolve("C:/mine"));
    expect(await loginProfile([], {}, async () => "C:/helper")).toBe(path.resolve("C:/helper"));
    expect(await loginProfile([], { LOCALAPPDATA: "C:/local" }, none)).toBe(path.resolve("C:/local/IconSplitter/getty-profile"));
  });

  it("visits no website while it changes the setting", () => {
    const args = quietArgs(["--headless=new", "--restore-last-session", "about:blank"]);
    expect(args).not.toContain("--restore-last-session"); // the tabs of the last time would be loaded
    expect(args).toContain("--host-resolver-rules=MAP * ~NOTFOUND");
    expect(args.at(-1)).toBe("about:blank");
  });
});

describe("a login that lives as long as the browser", () => {
  it("knows from the profile whether Chrome keeps it when the window is closed", () => {
    const dir = temp();
    expect(keepsLogins(dir)).toBe(false);
    mkdirSync(path.join(dir, "Default"));
    writeFileSync(path.join(dir, "Default", "Preferences"), "{broken");
    expect(keepsLogins(dir)).toBe(false);
    writeFileSync(path.join(dir, "Default", "Secure Preferences"), JSON.stringify({ session: { restore_on_startup: 1 } }));
    expect(keepsLogins(dir)).toBe(true);
  });

  it.skipIf(!findBrowser(process.env, NAMING).found)("is kept from then on (real Chrome)", async () => {
    const dir = temp();
    expect(await keepLogins(dir)).toBe(true);
    expect(keepsLogins(dir)).toBe(true);
  }, 30_000);
});

describe("a window the user opened", () => {
  const held = async (commandLine: (dir: string) => string) => {
    const dir = temp();
    writeFileSync(path.join(dir, "lockfile"), "");
    const killed: number[][] = [];
    const result = await launchBrowser({
      naming: NAMING, profileDir: dir, env: { X_BROWSER: process.execPath }, timeoutMs: 200, settleMs: 0, probeSocket: async () => null,
      spawnFn: () => ({ exitCode: 1, once: () => {} }) as never, killPids: (pids) => { killed.push(pids); },
      listProcesses: async () => JSON.stringify([{ ProcessId: 7, CommandLine: commandLine(dir) }, { ProcessId: 8, CommandLine: `chrome.exe --type=renderer --user-data-dir=${dir}` }]),
    });
    return { killed, reason: String(result.reason) };
  };

  it("is never closed by the app; it asks the user to close it", async () => {
    const { killed, reason } = await held((dir) => `chrome.exe --user-data-dir=${dir} https://contributor.stock.adobe.com`);
    expect(killed).toEqual([]);
    expect(reason).toMatch(/you opened yourself.*close it, then start again/);
  });

  it("is not mixed up with the app's own stuck browser, which is still freed", async () => {
    expect((await held((dir) => `chrome.exe --remote-debugging-port=0 --user-data-dir=${dir}`)).killed).toEqual([[7, 8]]);
  });

  it("has a start file next to the others", () => {
    expect(readFileSync("stock_login.bat", "utf8")).toMatch(/node tools\\bridge\\stocklogin\.mjs %\*/);
  });
});
