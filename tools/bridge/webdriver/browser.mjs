// browser.mjs — finds, launches and stops the Chrome/Edge instance a helper
// feature drives (Getty web upload, ChatGPT web generation). Feature-neutral:
// every env variable, temp-folder prefix and user hint comes from the caller's
// `naming` (see gettyweb/browser.mjs, aichat/browser.mjs), so one feature's
// settings never redirect — or appear in the errors of — another. Headless
// unless the caller asks for a visible window. Zero dependencies.
//
// naming = { browserEnv, cdpEnv, tempPrefix, retry }
//   browserEnv  env var with an explicit browser executable
//   cdpEnv      env var with a loopback DevTools endpoint to attach to
//   tempPrefix  throwaway-profile folder prefix in the OS temp dir
//   retry       the user's retry action, e.g. "retry the upload"

import { execFile, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openCdp } from "./cdp.mjs";

const LAUNCH_TIMEOUT_MS = 25000;
// A browser that is asked to close writes its cookies (the site sign-in) to the
// profile; a force-kill can lose the last 30 s of them. Give it a moment.
const CLOSE_TIMEOUT_MS = 8000;
// A named profile's browser is kept between runs so the next upload reuses the
// signed-in window; it is closed politely after this much idleness.
const KEEP_ALIVE_MS = 600000;

/** Absolute browser candidates per platform (Edge is the Windows fallback). */
function absoluteCandidates(env, naming) {
  const programFiles = env.ProgramFiles ?? "C:\\Program Files";
  const programFilesX86 = env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)";
  const localAppData = env.LOCALAPPDATA ?? "";
  return [
    env[naming.browserEnv] ?? "",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/microsoft-edge",
    "/snap/bin/chromium",
    path.join(programFiles, "Google", "Chrome", "Application", "chrome.exe"),
    path.join(programFilesX86, "Google", "Chrome", "Application", "chrome.exe"),
    path.join(localAppData, "Google", "Chrome", "Application", "chrome.exe"),
    path.join(programFilesX86, "Microsoft", "Edge", "Application", "msedge.exe"),
    path.join(programFiles, "Microsoft", "Edge", "Application", "msedge.exe"),
    path.join(programFiles, "Chromium", "Application", "chrome.exe"),
  ].filter((candidate) => candidate !== "");
}

/** PATH lookup without a shell (Windows PATH uses `;`, POSIX `:`). */
function fromPath(env, names) {
  const dirs = String(env.PATH ?? "").split(path.delimiter).filter(Boolean);
  const exts = process.platform === "win32" ? [".exe", ""] : [""];
  for (const name of names) {
    for (const dir of dirs) {
      for (const ext of exts) {
        const candidate = path.join(dir, name + ext);
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  return null;
}

/** What to do when no browser is found, in the caller's own variable names. */
export function browserFix(naming) {
  return `install Google Chrome or Microsoft Edge, or set ${naming.browserEnv} to the browser executable, or set ${naming.cdpEnv} to an already-running Chrome DevTools endpoint (--remote-debugging-port=9222)`;
}

/** The browser executable to launch, or an honest fix hint. */
export function findBrowser(env, naming) {
  // An explicit choice is never replaced by another browser (2026-12-01): a set override that does not exist is
  // "not found" — it used to fall through to an installed Chrome, so on a machine that has one the tests that
  // say "no browser" launched the real browser and waited 30 s each for their time-out.
  const override = String(env[naming.browserEnv] ?? "").trim();
  if (override !== "") return existsSync(override) ? { found: true, path: override } : { found: false, path: null, fix: browserFix(naming) };
  const candidates = absoluteCandidates(env, naming);
  const found = candidates.find((candidate) => existsSync(candidate))
    ?? fromPath(env, ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "chrome", "msedge"]);
  return found ? { found: true, path: found } : { found: false, path: null, fix: browserFix(naming) };
}

function launchArgs(profileDir, headed) {
  const args = [
    headed ? "" : "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profileDir}`,
    // Restoring the last session also restores its session cookies, so a sign-in
    // that lives only in memory survives a browser restart.
    "--restore-last-session",
    "--no-first-run", "--no-default-browser-check", "--disable-extensions",
    "--disable-background-networking", "--disable-sync", "--disable-translate",
    "--disable-features=Translate,MediaRouter", "--mute-audio",
    "--remote-allow-origins=*",
    "about:blank",
  ];
  return args.filter(Boolean);
}

/** Removes a DevToolsActivePort left behind by an earlier run. */
function clearActivePort(dir) {
  try { rmSync(path.join(dir, "DevToolsActivePort"), { force: true }); } catch { /* nothing to clear */ }
}

/** Reads Chrome's DevToolsActivePort file: line 1 port, line 2 browser path. */
function readActivePort(profileDir) {
  try {
    const [port, wsPath] = readFileSync(path.join(profileDir, "DevToolsActivePort"), "utf8").split("\n");
    const number = Number(port);
    if (!Number.isInteger(number) || number <= 0 || !wsPath?.startsWith("/devtools/")) return null;
    return { port: number, wsPath: wsPath.trim() };
  } catch {
    return null;
  }
}

/** Attach-mode endpoint: only a loopback DevTools URL is ever contacted. */
export function parseCdpEndpoint(raw) {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  try {
    const url = new URL(raw.trim());
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (!["127.0.0.1", "::1", "localhost"].includes(host)) return null;
    return url;
  } catch {
    return null;
  }
}

async function browserSocketFromHttp(endpoint) {
  return socketFromPort(Number(endpoint.port || 9222), 5000);
}

/**
 * A reusable profile directory when the user asked for one, else `null` (a
 * throwaway profile). Reusing a profile is what stops a site's "remember this
 * device" verification from firing on every run.
 */
export function resolveProfileDir(raw) {
  const value = typeof raw === "string" ? raw.trim() : "";
  return value === "" ? null : path.resolve(value);
}

/** Lock files a running Chrome/Edge keeps inside its profile folder. */
const PROFILE_LOCKS = ["SingletonLock", "SingletonCookie", "SingletonSocket", "lockfile"];

/** Lock file names present in a profile folder (a browser may already own it). */
export function profileLocks(dir) {
  const value = typeof dir === "string" ? dir.trim() : "";
  if (value === "") return [];
  return PROFILE_LOCKS.filter((name) => existsSync(path.join(value, name)));
}

/** One argument of a command line, unquoted. */
function cleanToken(raw) {
  const token = raw.trim().replace(/^"|"$/g, "");
  return token.replace(/^--user-data-dir=?/, "");
}

/**
 * Every `--user-data-dir=<folder>` value in one command line, so a browser can
 * be matched to the profile folder it was started with and nothing else is.
 */
function profileArgs(commandLine) {
  const out = [];
  for (const raw of String(commandLine ?? "").match(/--user-data-dir=(?:"[^"]*"|\S+)/g) ?? []) {
    out.push(cleanToken(raw.slice("--user-data-dir=".length)));
  }
  return out;
}

/** True when a command line was started with exactly this profile folder. */
function usesProfile(commandLine, dir) {
  const wanted = [path.resolve(dir), path.resolve(dir).toLowerCase()];
  return profileArgs(commandLine).some((value) => {
    const resolved = path.resolve(value);
    return resolved === wanted[0] || resolved.toLowerCase() === wanted[1];
  });
}

/**
 * PIDs of the browsers started with `dir` as their profile folder, read from a
 * PowerShell/JSON or `ps` listing. Browsers using another folder are never
 * included: only the helper's own window may be reset.
 */
export function profileProcessIds(listing, dir) {
  return [...new Set(profileProcesses(listing, dir).map((entry) => entry.pid))];
}

/**
 * A window the user opened by hand on this profile (to sign in, 2026-12-22): its
 * main process has no DevTools port, which every browser of the helper has. It is
 * never killed; the user may be in the middle of a sign-in.
 */
export function openedByHand(listing, dir) {
  return profileProcesses(listing, dir).some(({ commandLine }) => !/\s--type=/.test(commandLine) && !commandLine.includes("--remote-debugging-"));
}

function profileProcesses(listing, dir) {
  const text = typeof listing === "string" ? listing.trim() : "";
  if (text === "" || typeof dir !== "string" || dir.trim() === "") return [];
  const found = [];
  const push = (pid, commandLine) => {
    const number = Number(pid);
    if (Number.isInteger(number) && number > 0 && usesProfile(commandLine, dir)) found.push({ pid: number, commandLine: String(commandLine) });
  };
  try {
    const parsed = JSON.parse(text);
    const rows = Array.isArray(parsed) ? parsed : [parsed];
    for (const row of rows) push(row?.ProcessId ?? row?.pid, row?.CommandLine ?? row?.args);
  } catch {
    for (const line of text.split("\n")) {
      const match = /^\s*(\d+)\s+(.*)$/.exec(line);
      if (match) push(match[1], match[2]);
    }
  }
  return found;
}

/** The command line of every Chrome/Edge process on this machine. */
function listBrowserProcesses() {
  if (process.platform === "win32") {
    const script = "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe' OR Name='msedge.exe'\" "
      + "| Select-Object ProcessId,CommandLine | ConvertTo-Json -Compress";
    return new Promise((resolve, reject) => {
      execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { timeout: 15000 },
        (err, stdout) => (err ? reject(err) : resolve(String(stdout ?? ""))));
    });
  }
  return new Promise((resolve, reject) => {
    execFile("ps", ["-eo", "pid=,args="], { timeout: 15000 },
      (err, stdout) => (err ? reject(err) : resolve(String(stdout ?? ""))));
  });
}

/** Ends one process tree (Windows keeps children, POSIX needs -TERM). */
function killPid(pid) {
  if (process.platform === "win32") {
    try { execFile("taskkill", ["/F", "/T", "/PID", String(pid)], { timeout: 10000 }, () => {}); } catch { /* already gone */ }
    return;
  }
  try { process.kill(pid, "SIGTERM"); } catch { /* already gone */ }
}

function removeProfileLocks(dir) {
  for (const name of PROFILE_LOCKS) {
    try { rmSync(path.join(dir, name), { force: true }); } catch { /* lock already gone */ }
  }
  clearActivePort(dir);
}

/**
 * Frees a profile folder the helper owns: ends only the browsers started with
 * that folder, then removes the lock files a crash leaves behind. Nothing else
 * on the machine is touched, so no manual "close every window" step is needed.
 */
export async function resetProfile(dir, options = {}) {
  const folder = typeof dir === "string" ? dir.trim() : "";
  if (folder === "") return { reset: false, killed: [], reason: null };
  const list = options.listProcesses ?? listBrowserProcesses;
  const kill = options.killPids ?? ((pids) => pids.forEach(killPid));
  let listing;
  try {
    listing = await list();
  } catch (err) {
    return { reset: false, killed: [], reason: String(err?.message ?? "the browser list could not be read").slice(0, 200) };
  }
  const pids = profileProcessIds(listing, folder);
  if (pids.length > 0) {
    kill(pids);
    await new Promise((resolve) => setTimeout(resolve, options.settleMs ?? 400));
  }
  removeProfileLocks(folder);
  return { reset: true, killed: pids, reason: null };
}

/**
 * Whether a profile folder can be reused: attach to a browser that already
 * answers on its DevTools port, launch in a free folder, and reset (once) a
 * browser that still holds the folder without exposing a port.
 */
export function decideProfileUse({ locked, answers }) {
  if (answers) return "attach";
  return locked ? "busy" : "launch";
}

/** The DevTools WebSocket of one loopback port, or null when nothing answers. */
async function socketFromPort(port, timeoutMs = 2000) {
  if (!Number.isInteger(port) || port <= 0) return null;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(timeoutMs) });
    const body = await res.json();
    const socket = typeof body?.webSocketDebuggerUrl === "string" ? body.webSocketDebuggerUrl : "";
    return /^ws:\/\/(127\.0\.0\.1|\[::1\]|localhost)[:/]/.test(socket) ? socket : null;
  } catch {
    return null;
  }
}

/** A browser already running on this profile folder, if its port still answers. */
async function existingBrowser(dir, probe) {
  const active = readActivePort(dir);
  if (!active) return null;
  const socket = await probe(active.port);
  return socket === null ? null : { port: active.port, socket };
}

/**
 * Browsers kept for the next run, per profile folder. A new run that attaches to
 * one must cancel its idle close, or the browser would vanish mid-upload.
 */
const keptAlive = new Map();

/** Stops the idle close of a profile a new run is about to reuse. */
export function cancelIdleClose(dir) {
  const entry = keptAlive.get(dir);
  if (!entry) return false;
  entry.cancel();
  return true;
}

function keepAliveUntilIdle(dir, close, ms) {
  keptAlive.get(dir)?.cancel();
  const timer = setTimeout(() => { keptAlive.delete(dir); void close(); }, ms);
  timer.unref?.();
  keptAlive.set(dir, { cancel: () => { clearTimeout(timer); keptAlive.delete(dir); } });
}

/** Asks Chrome to shut itself down over DevTools; resolves true when it took. */
async function closeOverCdp(socket, openFn = openCdp) {
  if (typeof socket !== "string" || socket === "") return false;
  let connection = null;
  try {
    connection = openFn(socket);
    await connection.ready;
    await connection.send("Browser.close", {});
    return true;
  } catch {
    // The socket usually drops as the browser leaves; that is still a clean exit.
    return true;
  } finally {
    try { connection?.close(); } catch { /* already gone */ }
  }
}

/** Waits for a launched browser to leave on its own. */
function waitForExit(child, ms) {
  if (child?.exitCode !== null && child?.exitCode !== undefined) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    timer.unref?.();
    child?.once?.("exit", () => { clearTimeout(timer); resolve(true); });
  });
}

/** Closes the browser including its child processes (Windows keeps a tree). */
function killTree(child) {
  if (child.exitCode !== null) return;
  if (process.platform === "win32" && typeof child.pid === "number") {
    try {
      spawn("taskkill", ["/F", "/T", "/PID", String(child.pid)], { stdio: "ignore" });
      return;
    } catch {
      // fall through to the plain kill below
    }
  }
  try { child.kill(); } catch { /* already gone */ }
}

function profileBusyFix(dir, naming) {
  return `the Chrome/Edge profile folder ${dir} is held by a browser window that does not expose a DevTools port — the helper tried to end it; close that window yourself or delete the folder and retry, or set ${naming.cdpEnv}`;
}

/** Frees a profile that is held without a DevTools port; null = free now, else why the launch cannot go on. */
async function freeProfile(dir, options) {
  const refuse = (reason) => ({ ok: false, code: "browser", reason });
  if (options.resetProfile === false) return refuse(profileBusyFix(dir, options.naming));
  let listing = null;
  const listProcesses = () => { listing ??= (options.listProcesses ?? listBrowserProcesses)(); return listing; };
  if (openedByHand(await listProcesses().catch(() => ""), dir)) {
    return refuse(`a browser window that you opened yourself still uses the profile folder ${dir} — close it, then ${options.naming.retry}`);
  }
  const reset = await resetProfile(dir, { ...options, listProcesses });
  return reset.reset === true ? null : refuse(`${profileBusyFix(dir, options.naming)} (${reset.reason ?? "the browser could not be reset"})`);
}

/**
 * Launches a browser profile and returns its loopback DevTools WebSocket.
 * `stop()` closes the browser unless keepOpen is requested; temporary profiles
 * are then removed only after the user closes Chrome. The socket
 * is verified before it is handed out, so a stale DevToolsActivePort from a
 * previous run is never mistaken for a live browser.
 */
export async function launchBrowser(options) {
  const naming = options.naming;
  const found = findBrowser(options.env ?? process.env, naming);
  if (!found.found) return { ok: false, code: "browser", reason: found.fix };
  const probe = options.probeSocket ?? socketFromPort;
  const spawnFn = options.spawnFn ?? spawn;
  const reusable = resolveProfileDir(options.profileDir);
  if (reusable !== null) {
    const running = await existingBrowser(reusable, probe);
    if (running) {
      // This run owns the window now; its idle close must not fire underneath it.
      cancelIdleClose(reusable);
      return { ok: true, ...running, stop: () => {} };
    }
    const locked = profileLocks(reusable).length > 0;
    if (decideProfileUse({ locked, answers: false }) === "busy") {
      const held = await freeProfile(reusable, options);
      if (held !== null) return held;
      const afterReset = await existingBrowser(reusable, probe);
      if (afterReset) return { ok: true, ...afterReset, stop: () => {} };
    }
    clearActivePort(reusable);
  }
  const profileDir = reusable ?? mkdtempSync(path.join(tmpdir(), naming.tempPrefix));
  const child = spawnFn(found.path, launchArgs(profileDir, options.headed === true), { stdio: "ignore" });
  const removeTemporaryProfile = () => {
    if (reusable !== null) return;
    try { rmSync(profileDir, { recursive: true, force: true }); } catch { /* profile already gone */ }
  };
  child.once("exit", removeTemporaryProfile);
  let socketUrl = null;
  const graceful = options.gracefulClose ?? ((url) => closeOverCdp(url));
  const closeTimeoutMs = options.closeTimeoutMs ?? CLOSE_TIMEOUT_MS;
  // Polite first: Chrome flushes cookies and session data only on a real exit,
  // so the profile still knows this device the next time it is launched.
  const close = async () => {
    await graceful(socketUrl).catch(() => false);
    if (await waitForExit(child, closeTimeoutMs)) {
      removeTemporaryProfile();
      return "closed";
    }
    killTree(child);
    removeTemporaryProfile();
    return "killed";
  };
  const stop = ({ keepOpen = false, force = false } = {}) => {
    // A visible window, or a named profile between runs, stays — that kept
    // browser is exactly what makes the next upload skip the sign-in.
    if (keepOpen || (reusable !== null && !force)) {
      child.unref?.();
      if (!keepOpen && reusable !== null) keepAliveUntilIdle(reusable, close, options.idleMs ?? KEEP_ALIVE_MS);
      return "kept";
    }
    void close();
    return "closing";
  };
  const deadline = Date.now() + (options.timeoutMs ?? LAUNCH_TIMEOUT_MS);
  let lastPort = null;
  while (Date.now() < deadline) {
    const active = readActivePort(profileDir);
    if (active) {
      lastPort = active.port;
      const socket = await probe(active.port);
      if (socket) {
        socketUrl = socket;
        return { ok: true, port: active.port, socket, stop, launched: true };
      }
    }
    if (child.exitCode !== null && active === null && lastPort === null) break;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  stop({ force: true });
  const where = reusable === null ? "the temporary profile" : `the profile folder ${reusable}`;
  const port = lastPort === null ? "" : ` (DevTools port ${lastPort} did not accept a connection)`;
  return {
    ok: false,
    code: "browser",
    reason: `the browser did not open a usable DevTools port${port} — ${naming.retry} (the helper frees ${where} on its own), or set ${naming.cdpEnv}`,
  };
}

/**
 * The DevTools endpoint to attach to: an explicit `cdpUrl`, else the caller's
 * own `naming.cdpEnv` — never another feature's variable. Loopback only.
 */
export function cdpEndpointOf(options) {
  return parseCdpEndpoint(options.cdpUrl ?? (options.env ?? process.env)[options.naming.cdpEnv]);
}

/** Attach to a browser the user started, else launch one. */
export async function connectBrowser(options) {
  const endpoint = cdpEndpointOf(options);
  if (!endpoint) return launchBrowser(options);
  try {
    const socket = endpoint.protocol === "ws:" ? endpoint.href : await browserSocketFromHttp(endpoint);
    if (!socket) return { ok: false, code: "browser", reason: "the DevTools endpoint did not return a browser WebSocket" };
    return { ok: true, port: Number(endpoint.port || 9222), socket, stop: () => {} };
  } catch (err) {
    return { ok: false, code: "browser", reason: `cannot reach ${options.naming.cdpEnv}: ${(err).message}` };
  }
}
