// tools/bridge/server.mjs — the Inkscape helper (2026-10-09, design D2): a
// tiny HTTP server on 127.0.0.1 that lets the browser app run Inkscape on
// this machine. Routes: `GET /health` (is Inkscape here, which version),
// `POST /convert/eps` (SVG text in, EPS text out — or a JSON `{ reason }`,
// never a half file), and `/` serving `dist/` so `run_app_inkscape.bat` can
// open the app from the SAME origin (no CORS at all). Privacy (RULE 20
// adapted): loopback only; the log names method, status, duration and byte
// counts — never content, never a file name from the package. No dependencies.
//
//   node tools/bridge/server.mjs [--port 47391] [--inkscape <path>] [--dist <dir>]
//   Getty web: [--getty-headed] [--getty-cdp <loopback devtools url>]
//              [--getty-profile <dir>]  (reuse a profile so Getty remembers it)
//              [--getty-check]  (launch, verify the DevTools socket, exit)
//              [--getty-reset]  (end a stuck Getty browser, clear its profile)
//   ChatGPT web SVG generation: [--aichat-profile <dir>] [--aichat-headless]
//              [--aichat-cdp <loopback devtools url>]
//   Adobe Stock submit run (adobeweb/): [--adobe-profile <dir>]
//   env: INKSCAPE_PATH, BRIDGE_TIMEOUT_MS (60000), BRIDGE_MAX_BYTES (20 MB)
//
// 2026-11-01: whitespace-only touch, on purpose — it moves the helper code stamp so
// one real cycle runs end to end: exit 75 -> supervisor rebuilds the app -> the open
// page sees the new `served` stamp on /health -> it reloads itself and says so.

import "./threads.mjs"; // first: before anything reads a file
import { createServer, request as httpRequest } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { appWatchPaths, servedBundle } from "./distfresh.mjs";
import { buildAppStaged } from "./appbuild.mjs";
import { watchAppSources, watchOwnCode } from "./autoupdate.mjs";
import { installCrashGuards } from "./guards.mjs";
import { commitTitle } from "./updategate.mjs";
import { readCommit } from "./updatewatch.mjs";
import { handleEspOAuthCallback, handleEspOAuthStart, handleEspOAuthStatus } from "./esp/oauth.mjs";
import { connectBrowser, findBrowser, resetProfile, resolveProfileDir } from "./gettyweb/browser.mjs";
import { openCdp } from "./gettyweb/cdp.mjs";
import {
  gettyWebBusy, gettyWebHealth, handleGettyWebClose, handleGettyWebFinish, handleGettyWebProgress, handleGettyWebSkipWait,
  releaseIdleSessions,
  handleGettyWebTest, handleGettyWebUpload,
} from "./gettyweb/routes.mjs";
import { cdpFailureReason } from "./gettyweb/session.mjs";
import {
  aichatBusy, aichatHealth, handleAichatCancel, handleAichatClose, handleAichatProgress, handleAichatSend,
} from "./aichat/routes.mjs";
import { adobeWebBusy, adobeWebHealth, handleAdobeWeb } from "./adobeweb/routes.mjs";
import { handleRf123Web, rf123WebBusy, rf123WebHealth } from "./rf123web/routes.mjs";
import { creativeWebBusy, creativeWebHealth, handleCreativeWeb, isPluginAsk, isPluginCall } from "./creativeweb/routes.mjs";
import { handleShutterWeb, shutterWebBusy, shutterWebHealth } from "./shutterweb/routes.mjs";
import { convertEps, findInkscape } from "./inkscape.mjs";
import { handleFtpsClose, handleFtpsTest, handleFtpsUpload } from "./ftps/routes.mjs";
import { defaultLibraryFile, handleLibrary } from "./library/routes.mjs";
import { createDatabases } from "./library/databases.mjs";
import { createPerf } from "./perf/routes.mjs";
import { handleOpenFolder } from "./openfolder.mjs";
import { handleFindFolder } from "./findfolder.mjs";
import { handleFolder } from "./folder/routes.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "..", "..");
const DEFAULT_PORT = 47391;
const ALLOWED_ORIGIN = /^(null|https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };

/** --flag value pairs from argv; a flag with no value becomes `true`. */
function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith("--")) continue;
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) { out[argv[i].slice(2)] = true; continue; }
    out[argv[i].slice(2)] = value;
    i += 1;
  }
  return out;
}

/** Getty web flags so a first run can be watched without setting env vars. */
function applyGettyFlags(parsed) {
  if (["1", "true", true].includes(parsed["getty-headed"])) process.env.GETTY_WEB_HEADED = "1";
  if (typeof parsed["getty-cdp"] === "string" && parsed["getty-cdp"] !== "") {
    process.env.GETTY_WEB_CDP = parsed["getty-cdp"];
  }
  if (typeof parsed["getty-profile"] === "string" && parsed["getty-profile"] !== "") {
    process.env.GETTY_WEB_PROFILE = parsed["getty-profile"];
  }
  applyAichatFlags(parsed);
}

/** ChatGPT web flags: the sign-in profile, a hidden window, an attach endpoint. */
function applyAichatFlags(parsed) {
  if (typeof parsed["aichat-profile"] === "string" && parsed["aichat-profile"] !== "") process.env.AICHAT_PROFILE = parsed["aichat-profile"];
  if (["1", "true", true].includes(parsed["aichat-headless"])) process.env.AICHAT_HEADLESS = "1";
  if (typeof parsed["aichat-cdp"] === "string" && parsed["aichat-cdp"] !== "") process.env.AICHAT_CDP = parsed["aichat-cdp"];
  if (typeof parsed["adobe-profile"] === "string") process.env.ADOBE_WEB_PROFILE = parsed["adobe-profile"];
}

const args = parseArgs(process.argv.slice(2));
// `--self-test` (2026-11-13): every module above has loaded — the running helper
// asks this of NEW code before it hands over, so a broken commit never crash-loops.
if (args["self-test"] === true) {
  console.log("helper self-test: all modules load");
  process.exit(0);
}
applyGettyFlags(args);
const config = {
  port: Number(args.port ?? process.env.BRIDGE_PORT ?? DEFAULT_PORT),
  inkscape: args.inkscape,
  dist: path.resolve(args.dist ?? path.join(REPO_ROOT, "dist")),
  autoBuildDist: args.dist === undefined && !process.env.VITEST && args["no-auto-build"] === undefined,
  timeoutMs: Number(process.env.BRIDGE_TIMEOUT_MS ?? 60000),
  maxBytes: Number(process.env.BRIDGE_MAX_BYTES ?? 20 * 1024 * 1024),
  ftpMaxBytes: Number(process.env.BRIDGE_FTP_MAX_BYTES ?? 120 * 1024 * 1024),
  // A Getty batch is up to 100 pairs of files, so its request is far bigger than
  // one FTPS file; the app also caps a batch's bytes, this is the backstop.
  gettyMaxBytes: Number(process.env.GETTY_WEB_MAX_BYTES ?? 256 * 1024 * 1024),
  tmpRoot: process.env.BRIDGE_TMP,
  // A `git pull` under a running helper must not leave the old code in memory: the
  // helper watches its own files and asks the launcher for a restart in place.
  updateWatch: args["no-update-watch"] === undefined && process.env.BRIDGE_NO_UPDATE_WATCH !== "1",
  updateCheckMs: Math.max(200, Number(args["update-check-ms"] ?? process.env.BRIDGE_UPDATE_CHECK_MS ?? 10_000) || 10_000),
  // An update waits until the watched files stayed the same this long (an edit or a pull in progress).
  updateQuietMs: Math.max(0, Number(args["update-quiet-ms"] ?? process.env.BRIDGE_UPDATE_QUIET_MS ?? 20_000) || 0),
  selfTestScript: typeof args["self-test-script"] === "string" ? path.resolve(args["self-test-script"]) : path.join(HERE, "server.mjs"),
  watchDirs: typeof args["watch-dir"] === "string" ? [path.resolve(args["watch-dir"])] : [HERE],
  // A pull that changes only the APP cannot wait for someone to press F5: the
  // helper rebuilds the bundle in place so the open page reloads onto it. The
  // helper itself does not restart for app code — an upload keeps its window.
  appWatch: args["no-app-watch"] === undefined && process.env.BRIDGE_NO_APP_WATCH !== "1",
  appDirs: typeof args["app-dir"] === "string" ? [path.resolve(args["app-dir"])] : appWatchPaths(REPO_ROOT),
  buildCmd: typeof args["build-cmd"] === "string" ? args["build-cmd"] : (process.env.BRIDGE_BUILD_CMD ?? "npm run build"),
  buildCwd: typeof args["build-cwd"] === "string" ? path.resolve(args["build-cwd"]) : REPO_ROOT,
  restarts: Math.max(0, Number(process.env.BRIDGE_RESTARTS ?? 0) || 0),
  // The library database (2026-12-18, library/db.mjs): one SQLite file on this machine, outside the browser.
  // `--library` / ICONSPLITTER_LIBRARY names it for this run; else the choice made in the app (library/databases.mjs), else the default.
  library: typeof args.library === "string" ? args.library : process.env.ICONSPLITTER_LIBRARY,
  // Where that choice is kept — beside the default database unless told otherwise (tests).
  librarySettings: path.resolve(typeof args["library-settings"] === "string" ? args["library-settings"] : path.join(path.dirname(defaultLibraryFile()), "databases.json")),
};
// How hard the app works, and what it does to this PC (2026-12-25, perf/): beside the library's settings, measured once a page reports.
const startedOn = readCommit(REPO_ROOT);
const perf = createPerf({
  folder: path.dirname(config.librarySettings), on: args["no-perf"] === undefined, version: () => startedOn,
  titleOf: async (sha) => await commitTitle(REPO_ROOT, sha) ?? sha,
});
const databases = createDatabases({
  defaultFile: defaultLibraryFile(), settings: config.librarySettings, pinnedFile: config.library ? path.resolve(config.library) : null,
});

let queue = Promise.resolve(); // one conversion at a time; the batch is sequential anyway

/** CORS/PNA headers for an allowed origin; false when the origin is foreign. */
function cors(req, res) {
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  if (!ALLOWED_ORIGIN.test(origin) && !isPluginCall(origin, (req.url ?? "/").split("?")[0])) return false;
  res.setHeader("access-control-allow-origin", origin);
  res.setHeader("vary", "origin");
  res.setHeader("access-control-allow-methods", "GET, POST, OPTIONS");
  res.setHeader("access-control-allow-headers", "content-type, x-ftps-config, x-getty-web-config");
  res.setHeader("access-control-expose-headers", "x-inkscape-version");
  if (req.headers["access-control-request-private-network"] === "true") res.setHeader("access-control-allow-private-network", "true");
  return true;
}

const json = (res, status, body) => bytes(res, status, Buffer.from(JSON.stringify(body)));

/** An answer that is JSON already (the library's ready lists), or a file of another `type` (an AI picture). */
function bytes(res, status, body, type = "application/json; charset=utf-8") {
  res.writeHead(status, { "content-type": type, "content-length": body.length, "cache-control": "no-store" });
  res.end(body);
  return body.length;
}

/**
 * Reads a body up to `limit`; resolves null when it is larger, so the caller can
 * answer 413. An oversized body is **drained, not aborted**: closing the socket
 * mid-upload turns the helper's own answer into a network error the browser can
 * only report as "cannot reach the helper" (what a 209-icon run used to see).
 */
function readBody(req, limit) {
  return readUpTo(req, limit, (chunks) => Buffer.concat(chunks).toString("utf8"));
}

function readBinaryBody(req, limit) {
  return readUpTo(req, limit, (chunks) => Buffer.concat(chunks));
}

function readUpTo(req, limit, join) {
  // A declared length already over the limit still gets read to the end, so the
  // 413 is a real response the app can show instead of a reset connection.
  let tooBig = Number(req.headers["content-length"] ?? 0) > limit;
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (tooBig || size > limit) { tooBig = true; chunks.length = 0; return; }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(tooBig ? null : join(chunks)));
    req.on("error", reject);
  });
}

function health(res, port) {
  const inkscape = findInkscape(config.inkscape);
  return json(res, 200, {
    ok: inkscape.found, inkscape, ftps: { ready: true }, sftp: { ready: true }, esp: { ready: true },
    gettyWeb: gettyWebHealth(), aichat: aichatHealth(), adobeWeb: adobeWebHealth(), shutterWeb: shutterWebHealth(), rf123Web: rf123WebHealth(), creativeWeb: creativeWebHealth(), port,
    // The app can tell a helper that just picked up a new build from one that
    // needs the window closed by hand.
    // `served` is the bundle at `/` right now: the open tab compares its own stamp
    // with this one, so a rebuild it did not ask for ends in a reload, not a stale page.
    update: {
      watching: config.updateWatch, commit: readCommit(REPO_ROOT), restarts: config.restarts,
      served: servedBundle(path.join(config.dist, "index.html")),
    },
  });
}

async function convert(req, res) {
  const body = await readBody(req, config.maxBytes);
  if (body === null) {
    res.setHeader("connection", "close"); // the rest of the body is never read
    return json(res, 413, { reason: `the SVG is larger than the helper's limit (${config.maxBytes} bytes)` });
  }
  if (!/<svg[\s>]/.test(body)) return json(res, 400, { reason: "the body is not an SVG document" });
  const inkscape = findInkscape(config.inkscape);
  if (!inkscape.found) return json(res, 503, { reason: `Inkscape was not found — ${inkscape.fix}` });
  const result = await enqueue(() => convertEps(inkscape.path, body, {
    timeoutMs: config.timeoutMs, tmpRoot: config.tmpRoot, onKill: (kill) => res.once("close", () => { if (!res.writableEnded) kill(); }), // the browser went away (RULE 7)
  }));
  if (!result.ok) return json(res, result.status, { reason: result.reason });
  const bytes = Buffer.byteLength(result.eps);
  res.writeHead(200, { "content-type": "application/postscript", "content-length": bytes, "x-inkscape-version": inkscape.version });
  res.end(result.eps);
  return bytes;
}

function enqueue(job) {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}

/** `dist/` at `/`: index.html for `/`, files below dist only (no path escape), honest 404s. */
async function serveDist(url, res) {
  const rel = url === "/" ? "index.html" : decodeURIComponent(url.slice(1));
  const file = path.resolve(config.dist, rel);
  // Only a MISSING bundle is built on request (2026-11-13). A stale one is served
  // as it is: the app watcher rebuilds it once the change is committed and quiet —
  // a page load must never build a half-written edit.
  if (rel === "index.html" && config.autoBuildDist && !existsSync(file)) {
    console.log(`no built app yet — building it (${config.buildCmd})...`);
    const built = await buildAppStaged({ cmd: config.buildCmd, cwd: config.buildCwd, dist: config.dist, appDirs: config.appDirs });
    if (!built.ok) console.error(`Auto-build failed: ${built.reason}`);
  }
  if (!file.startsWith(config.dist + path.sep) || !existsSync(file) || !statSync(file).isFile()) {
    const hint = rel === "index.html" ? `no built app at ${config.dist} — run "npm run build" (or run_app_inkscape.bat) first` : "not found";
    return json(res, 404, { reason: hint });
  }
  const data = readFileSync(file);
  res.writeHead(200, {
    "content-type": MIME[path.extname(file)] ?? "application/octet-stream",
    "content-length": data.length,
    "cache-control": "no-store",
  });
  res.end(data);
  return data.length;
}

async function route(req, res, port) {
  const url = (req.url ?? "/").split("?")[0];
  if (req.method === "GET" && url === "/esp/oauth/callback") return handleEspOAuthCallback(req, res, port);
  if (!cors(req, res)) return json(res, 403, { reason: "only a local page (file://, localhost, 127.0.0.1) may use this helper" });
  if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return 0; }
  if (req.method === "POST" && url === "/shutdown" && req.headers["x-bridge-control"] === "restart") {
    const out = json(res, 200, { ok: true });
    setTimeout(() => process.exit(0), 50);
    return out;
  }
  if (req.method === "GET" && url === "/health") return health(res, port);
  if (req.method === "POST" && url === "/convert/eps") return convert(req, res);
  if (req.method === "POST" && url === "/esp/oauth/start") return handleEspOAuthStart(req, res, port, json);
  if (req.method === "GET" && url === "/esp/oauth/status") return handleEspOAuthStatus(req, res, port, json);
  if (req.method === "POST" && url === "/ftps/test") return handleFtpsTest(req, res, json);
  if (req.method === "POST" && url === "/ftps/upload") return handleFtpsUpload(req, res, config.ftpMaxBytes, json);
  if (req.method === "POST" && url === "/ftps/close") return handleFtpsClose(req, res, json);
  if (req.method === "POST" && url === "/getty-web/upload") {
    return handleGettyWebUpload(req, res, readBinaryBody, json, config.gettyMaxBytes);
  }
  if (req.method === "POST" && url === "/getty-web/test") return handleGettyWebTest(req, res, readBody, json);
  if (req.method === "POST" && url === "/getty-web/finish") return handleGettyWebFinish(req, res, readBody, json);
  if (req.method === "POST" && url === "/getty-web/close") return handleGettyWebClose(req, res, readBody, json);
  if (req.method === "GET" && url === "/getty-web/progress") return handleGettyWebProgress(req, res, json);
  if (req.method === "POST" && url === "/getty-web/skip-wait") return handleGettyWebSkipWait(req, res, readBody, json);
  if (req.method === "POST" && url === "/aichat/send") return handleAichatSend(req, res, readBody, json);
  if (req.method === "GET" && url === "/aichat/progress") return handleAichatProgress(req, res, json);
  if (req.method === "POST" && url === "/aichat/cancel") return handleAichatCancel(req, res, readBody, json);
  if (req.method === "POST" && url === "/aichat/close") return handleAichatClose(req, res, readBody, json);
  if (url.startsWith("/adobe-web/")) return handleAdobeWeb(req, res, url, { readBody, json });
  if (url.startsWith("/shutter-web/")) return handleShutterWeb(req, res, url, { readBody, json });
  if (url.startsWith("/rf123-web/")) return handleRf123Web(req, res, url, { readBody, json });
  if (url.startsWith("/creative-web/")) return handleCreativeWeb(req, res, url, { readBody, readBinaryBody, json, bytes, maxFile: config.ftpMaxBytes });
  if (url.startsWith("/folder/")) return handleFolder(req, res, url, { readBody, json });
  if (url.startsWith("/library/")) return handleLibrary(req, res, url, { readBody, json, bytes, databases });
  if (url.startsWith("/perf/")) return perf.handle(req, res, url, { readBody, json });
  if (req.method === "POST" && url === "/open-folder") return handleOpenFolder(req, res, readBody, json);
  if (req.method === "POST" && url === "/find-folder") return handleFindFolder(req, res, readBody, json);
  if (req.method === "GET") return serveDist(url, res);
  return json(res, 404, { reason: "not found" });
}

/**
 * A socket that the user already cancelled can fail long after its request
 * answered — a `STOR` reply timer that fires after `/ftps/close`, a data channel
 * that stalls mid-handshake. Node's default is to kill the process for that, which
 * is how one 30 s timeout ended a whole run. The helper logs the line and keeps
 * serving instead; the request that owned the socket already has its own failure.
 */
installCrashGuards(process, { log: (line) => console.error(`helper: ${line}`) });

/** Requests being served right now: a restart waits for them. Not for the plugin's question, which is held all day (creativeweb/pluginlink.mjs). */
let inFlight = 0;

/** True while an upload is moving, seen either as a request or as a live session. */
function busyWithUpload() {
  return inFlight > 0 || gettyWebBusy() || aichatBusy() || adobeWebBusy() || shutterWebBusy() || rf123WebBusy() || creativeWebBusy();
}

/** The update watchers (autoupdate.mjs): committed + quiet code only, self-tested, staged builds. */
function startUpdateWatchers() {
  const log = (line) => console.log(line);
  const error = (line) => console.error(line);
  watchOwnCode({
    config, repoRoot: REPO_ROOT, busy: busyWithUpload, release: releaseIdleSessions, exit: (code) => process.exit(code), log, error,
  });
  watchAppSources({ config, repoRoot: REPO_ROOT, log, error });
}

function logLine(req, res, started, bytes) {
  if ((req.url === "/perf/beat" || req.url === "/folder/read" || isPluginAsk(req.url)) && res.statusCode === 200) return; // every few seconds, and many in one scan: the window stays readable
  const ms = Date.now() - started;
  console.log(`${new Date().toISOString()} ${req.method} ${(req.url ?? "/").split("?")[0]} → ${res.statusCode} · ${ms} ms · ${bytes} B`);
}

// The Getty manifest now travels in the body; a generously raised header cap keeps
// an older app working, and stops Node answering 431 before a route can explain.
const server = createServer({ maxHeaderSize: 1024 * 1024 }, (req, res) => {
  const started = Date.now(), work = isPluginAsk(req.url) ? 0 : 1;
  inFlight += work;
  route(req, res, server.address()?.port ?? config.port)
    .then((bytes) => logLine(req, res, started, bytes ?? 0))
    .catch((error) => {
      if (!res.headersSent) json(res, 500, { reason: `helper error: ${error.message}` });
      logLine(req, res, started, 0);
    })
    .finally(() => { inFlight -= work; });
});

let retriedReplace = false;
function requestPreviousHelperExit(port, cb) {
  const req = httpRequest(
    { host: "127.0.0.1", port, path: "/shutdown", method: "POST", headers: { "x-bridge-control": "restart" }, timeout: 800 },
    (res) => { res.resume(); setTimeout(() => cb(res.statusCode === 200), 250); },
  );
  req.on("error", () => cb(false));
  req.end();
}

function startListening() {
  server.listen(config.port, "127.0.0.1", () => {
    const port = server.address().port;
    const inkscape = findInkscape(config.inkscape);
    console.log("FTPS upload helper: READY (/ftps/test, /ftps/upload, /ftps/close — FTPS :21 + SFTP :22, Inkscape not required)");
    console.log(inkscape.found ? `Inkscape ${inkscape.version} at ${inkscape.path}` : `Inkscape NOT found (optional, only for Inkscape EPS conversion) — ${inkscape.fix}`);
    console.log(`serving ${existsSync(path.join(config.dist, "index.html")) ? "the built app" : "NO built app yet"} from ${config.dist}`);
    if (process.env.GETTY_WEB_HEADED === "1") console.log("Getty web browser: VISIBLE window (--getty-headed)");
    const profile = resolveProfileDir(process.env.GETTY_WEB_PROFILE);
    if (profile !== null) {
      console.log(`Getty web browser: profile ${profile} — the sign-in is kept there and reused by later runs`);
    } else {
      console.log("Getty web browser: throwaway profile — pass --getty-profile <folder> to keep the Getty sign-in between runs");
    }
    const chat = aichatHealth();
    console.log(`ChatGPT web generation: ${chat.headed ? "visible" : "hidden"} browser, sign-in kept in ${chat.profile}`);
    console.log(`Adobe Stock submit: visible browser, sign-in kept in ${adobeWebHealth().profile}`);
    console.log(`Local helper listening on http://127.0.0.1:${port}  (loopback only)`);
    startUpdateWatchers();
    if (config.updateWatch) {
      const commit = readCommit(REPO_ROOT);
      const app = config.appWatch ? "new app code is rebuilt here and the open page reloads itself onto it" : "app code is not watched";
      console.log(`Update watch: ON — committed changes only: new helper code restarts it here after a self-test; ${app}${commit === null ? "" : ` (now at ${commit})`}`);
    }
  });
}

/**
 * `--getty-reset`: end the browser that still holds the Getty profile folder
 * (only that one) and clear its stale locks, without touching any other window.
 */
async function runGettyReset() {
  const profileDir = resolveProfileDir(process.env.GETTY_WEB_PROFILE);
  if (profileDir === null) {
    console.log("reset: no profile folder to reset — pass --getty-profile <folder> (env GETTY_WEB_PROFILE) or use --getty-check");
    return 1;
  }
  const result = await resetProfile(profileDir);
  if (result.reset !== true) {
    console.log(`reset: FAILED — ${result.reason ?? "the browser could not be ended"}`);
    return 1;
  }
  const ended = result.killed.length === 0
    ? "no browser was using the folder; its stale locks were cleared"
    : `ended ${result.killed.length} browser process(es) using the folder`;
  console.log(`reset: OK — ${ended}`);
  return 0;
}

/**
 * `--getty-check`: prove the Getty web browser can be launched and driven on
 * this machine, print exactly which step fails, and exit — no app needed.
 */
async function runGettyCheck() {
  const found = findBrowser();
  console.log(found.found ? `browser: ${found.path}` : `browser: NOT FOUND — ${found.fix}`);
  if (!found.found) return 1;
  const started = await connectBrowser({
    headed: process.env.GETTY_WEB_HEADED === "1",
    profileDir: process.env.GETTY_WEB_PROFILE,
    cdpUrl: process.env.GETTY_WEB_CDP,
  });
  if (!started.ok) {
    console.log(`launch: FAILED — ${started.reason}`);
    return 1;
  }
  console.log(`devtools: port ${started.port}`);
  const connection = openCdp(started.socket);
  const visible = process.env.GETTY_WEB_HEADED === "1";
  try {
    await connection.ready;
    console.log("socket: OK — the Getty web upload can drive this browser");
    return 0;
  } catch (error) {
    const profileDir = resolveProfileDir(process.env.GETTY_WEB_PROFILE) ?? undefined;
    console.log(`socket: FAILED — ${cdpFailureReason(error, { port: started.port, profileDir })}`);
    return 1;
  } finally {
    connection.close();
    if (visible) console.log("window: LEFT OPEN — close it when you are done looking");
    else started.stop({ force: true });
  }
}

if (args["getty-reset"] === true) {
  runGettyReset()
    .then((code) => process.exit(code))
    .catch((error) => { console.log(`reset: FAILED — ${error?.message ?? "unknown error"}`); process.exit(1); });
}

if (args["getty-check"] === true) {
  runGettyCheck()
    .then((code) => process.exit(code))
    .catch((error) => { console.log(`check: FAILED — ${error?.message ?? "unknown error"}`); process.exit(1); });
}

server.on("error", (error) => {
  if (error.code === "EADDRINUSE" && config.port === DEFAULT_PORT && !retriedReplace) {
    retriedReplace = true;
    requestPreviousHelperExit(config.port, (replaced) => {
      if (replaced) { startListening(); return; }
      console.error(`port ${config.port} is already in use — close the older helper window first (or pass --port)`);
      process.exit(1);
    });
    return;
  }
  console.error(error.code === "EADDRINUSE" ? `port ${config.port} is already in use — is the helper already running? (or pass --port)` : error.message);
  process.exit(1);
});

if (args["getty-check"] !== true && args["getty-reset"] !== true) startListening();
