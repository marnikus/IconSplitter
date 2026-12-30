// pluginroutes.mjs — what the plugin in the user's Chrome and the app's card about it ask the helper:
//   POST /creative-web/plugin/ask  { who, build, done }  held until there is a task   (the plugin only)
//   POST /creative-web/plugin/file { word }              the bytes of one file        (the plugin only)
//   GET  /creative-web/plugin/status[?wait=1]            { state, folder }            (the app)

import { readFileSync } from "node:fs";
import { parsedBody } from "../webdriver/runroutes.mjs";
import { stockOrigin } from "../webdriver/stockwindow.mjs";
import { CREATIVE_ORIGIN } from "./page.mjs";
import { pluginDir, pluginFiles, PLUGIN_ORIGIN, writePlugin } from "./pluginfiles.mjs";

const BASE = "/creative-web/plugin/";
/** An answer to a step may hold a whole reading of the page. */
const MAX_BODY = 1024 * 1024;

export const siteOrigin = (env = process.env) => stockOrigin(env.CREATIVE_WEB_ORIGIN, CREATIVE_ORIGIN);
/** The plugin's own name is let in at its own two doors, and nowhere else. */
export const isPluginCall = (origin, url) => origin === PLUGIN_ORIGIN && url.startsWith(BASE);
/** The question that is held for most of the time: no work, so no restart waits for it and the window's log does not name it. */
export const isPluginAsk = (url) => String(url ?? "").split("?")[0] === `${BASE}ask`;

/** The files for the helper on this port, made once. */
function createSet() {
  let made = null;
  return (port) => {
    made ??= { ...pluginFiles(`http://127.0.0.1:${port}`, siteOrigin()), dir: pluginDir(port) };
    writePlugin(made.dir, made.files);
    return made;
  };
}

export function pluginRoutes(link) {
  const filesFor = createSet();
  let build = null;
  const doors = {
    async ask(req, res, { readBody, json }) {
      const raw = parsedBody(await readBody(req, MAX_BODY));
      if (typeof raw?.who !== "string") return json(res, 400, { reason: "not a question of the plugin" });
      build ??= filesFor(req.socket.localPort).build;
      if (raw.build !== build) { filesFor(req.socket.localPort); link.noteOld(); return json(res, 200, { renew: true }); }
      const task = await link.ask(raw, (tell) => { res.once("close", () => { if (!res.writableEnded) tell(); }); });
      return res.destroyed ? 0 : json(res, 200, task);
    },
    async file(req, res, { readBody, json, bytes }) {
      const file = link.fileOf(parsedBody(await readBody(req, MAX_BODY))?.word);
      return file === null ? json(res, 404, { reason: "no such file" }) : bytes(res, 200, readFileSync(file), "application/octet-stream");
    },
  };
  const status = async (req, res, { json }) => {
    const { dir } = filesFor(req.socket.localPort);
    if (new URL(String(req.url), "http://127.0.0.1").searchParams.get("wait") === "1") await link.ready();
    return json(res, 200, { ok: true, state: link.state(), folder: dir });
  };
  return (req, res, url, tools) => {
    const what = url.slice(BASE.length);
    if (req.method === "GET" && what === "status") return status(req, res, tools);
    if (req.method !== "POST" || !Object.hasOwn(doors, what)) return tools.json(res, 404, { reason: "not found" });
    // Another page on this computer has no business here: it would be given the user's files.
    if (req.headers.origin !== PLUGIN_ORIGIN) return tools.json(res, 403, { reason: "only the plugin may ask this" });
    return doors[what](req, res, tools);
  };
}

export const isPluginRoute = (url) => url.startsWith(BASE);
