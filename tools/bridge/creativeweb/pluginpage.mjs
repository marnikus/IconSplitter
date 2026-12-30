// pluginpage.mjs — Creative Market's editor in the user's own Chrome, through the plugin (pluginlink.mjs): the same page
// (page.mjs `pageOf`) and so the same run as in the robot's window. Only how a step reaches the page differs.

import path from "node:path";
import { NEW_PAGE, pageOf } from "./page.mjs";

export const NO_PLUGIN = "the plugin in your Chrome does not answer: open Chrome, and look at “Your own Chrome” in the stock panel → Creative Market";
const ATTACH_MS = 600_000;
/** As Chrome on Windows names them when a person picks them. */
const TYPES = { ".zip": "application/x-zip-compressed", ".jpg": "image/jpeg" };
const GONE = /no tab with id|tab was closed|no window with id/i;
/** A page this plugin may not see: another site (a sign-in there), or Chrome's own page for an error. */
const ELSEWHERE = /cannot access|error page|cannot be scripted/i;
const AWAY = Object.freeze({
  origin: "", path: "", signIn: false, signedIn: false, editor: false, home: false, locked: false, form: null, sale: null, gallery: null, can: { save: false, publish: false }, dialog: null, problems: "", notice: "",
});

/** One tab in the user's Chrome. A closed one is told in the words the runs know. */
function createTab(link) {
  let tab = null, gone = false, stopped = false;
  const ask = async (what, more = {}, ms = undefined) => {
    if (stopped) throw new Error("the run was cancelled");
    const got = await link.send({ what, tab, ...more }, ms);
    if (got.wrong === undefined) return got.value;
    if (GONE.test(got.wrong)) { gone = true; throw new Error("the browser window was closed"); }
    throw Object.assign(new Error(got.wrong), { elsewhere: ELSEWHERE.test(got.wrong), page: got.wrong.startsWith("page: ") });
  };
  return {
    ask, closed: () => gone || !link.owned(),
    /** After Cancel nothing more is given out, until a new run opens its page. */
    stop() { stopped = true; link.drop(); },
    async open(url) { stopped = false; ({ tab } = await ask("open", { url })); gone = false; },
  };
}

/** Runs a step; between two pages there is nothing to read, and the flow reads again. */
const stepsIn = (tab) => async (step, arg) => {
  try {
    return await tab.ask("step", { name: step.name, arg });
  } catch (err) {
    if (err.elsewhere === true) return step.name === "readPage" ? AWAY : null;
    if (err.page === false) return null;
    throw err;
  }
};

/** `{ ok, page, front, close, closed }` like the robot's own window (../webdriver/stockwindow.mjs). */
export async function openPluginWindow(link, origin) {
  if (!await link.ready()) return { ok: false, code: "browser", reason: NO_PLUGIN };
  link.free();
  const tab = createTab(link);
  const page = pageOf(stepsIn(tab), {
    open: () => tab.open(`${origin}${NEW_PAGE}`),
    async attach(selector, paths) {
      const files = paths.map((file) => ({ word: link.offer(file), name: path.basename(file), type: TYPES[path.extname(file).toLowerCase()] ?? "" }));
      try { return await tab.ask("attach", { selector, files }, ATTACH_MS); } finally { link.withdraw(files.map((file) => file.word)); }
    },
    write: (text) => tab.ask("step", { name: "write", arg: text }),
  }, origin);
  const quietly = (what) => tab.ask(what).catch(() => null);
  return { ok: true, page: { ...page, stop: tab.stop }, front: () => quietly("front"), close: () => { void quietly("close"); }, closed: tab.closed };
}
