// worker.js — IconSplitter's plugin in the user's own Chrome (docs/current/sor/stock-upload-creative-plugin.md). It asks the
// app's helper on this computer what to do next, does it in a window it opened itself on creativemarket.com, and answers.
// It decides nothing: what is filled in and pressed is told by the helper (../flow.mjs), and done by steps.js in the page.
/* global AbortSignal, chrome, crypto, fetch, importScripts, setTimeout */
importScripts("config.js");
const { helper, site, build } = globalThis.ICONSPLITTER;
const who = crypto.randomUUID();
const PIECE = 3 * 1024 * 1024;
const LOAD_MS = 30_000;
const NOTHING_NEW_MS = 20_000;
/** The helper holds a question for 20 s; an answer that takes much longer does not come any more. */
const ASK_MS = 45_000;
const FILE_MS = 120_000;
/** So often it asks again by itself, a little later each time; then its clock does (30 s). */
const TRIES = 5;

const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

async function post(what, body, ms) {
  const res = await fetch(`${helper}/creative-web/plugin/${what}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`the helper answered HTTP ${res.status}`);
  return res;
}

/** The page is there, or takes too long: then the helper reads it as it is. */
async function loaded(tab) {
  for (const end = Date.now() + LOAD_MS; Date.now() < end;) {
    if ((await chrome.tabs.get(tab)).status === "complete") return;
    await pause(100);
  }
}

const callPage = async (tab, what, arg) => {
  const [got] = await chrome.scripting.executeScript({
    target: { tabId: tab }, args: [what, arg ?? null],
    func: (name, value) => (globalThis.iconSplitterPage === undefined ? null : globalThis.iconSplitterPage(name, value)),
  });
  return got?.result ?? null;
};

/** One step inside the page; a page that was just loaded gets the steps first. */
async function inPage(tab, what, arg) {
  let got = await callPage(tab, what, arg);
  if (got === null) {
    await chrome.scripting.executeScript({ target: { tabId: tab }, files: ["steps.js", "page.js"] });
    got = await callPage(tab, what, arg);
  }
  if (got === null) throw new Error("the page went away");
  if (got.wrong !== undefined) throw new Error(`page: ${got.wrong}`);
  return got.value;
}

const actions = {
  /** A new tab in the plugin's own window, and the old one goes: a page with unsaved changes would ask before it lets go. */
  async open({ tab, url }) {
    if (!url.startsWith(`${site}/`)) throw new Error("page: this plugin only opens Creative Market");
    const old = tab === null ? null : await chrome.tabs.get(tab).catch(() => null);
    const now = old === null ? (await chrome.windows.create({ url, focused: false, width: 1280, height: 900 })).tabs[0]
      : await chrome.tabs.create({ windowId: old.windowId, url, active: true });
    if (old !== null) await chrome.tabs.remove(old.id).catch(() => null);
    await chrome.tabs.update(now.id, { autoDiscardable: false });
    await loaded(now.id);
    return { tab: now.id };
  },
  step: ({ tab, name, arg }) => inPage(tab, name, arg),
  /** The files come from the helper, piece by piece: a message to a page has a limit. */
  async attach({ tab, selector, files }) {
    for (const [file, { word }] of files.entries()) {
      const bytes = new Uint8Array(await (await post("file", { word }, FILE_MS)).arrayBuffer());
      for (let at = 0; at < bytes.length; at += PIECE) await inPage(tab, "take", { file, at, piece: bytes.subarray(at, at + PIECE).toBase64() });
    }
    return inPage(tab, "attach", { selector, files: files.map(({ name, type }) => ({ name, type })) });
  },
  async front({ tab }) {
    const { windowId } = await chrome.tabs.update(tab, { active: true });
    await chrome.windows.update(windowId, { focused: true, drawAttention: true });
    return true;
  },
  async close({ tab }) { await chrome.tabs.remove(tab); return true; },
};

async function act({ id, what, ...task }) {
  try {
    return { id, value: await actions[what](task) ?? null };
  } catch (err) {
    return { id, wrong: String(err?.message ?? err).slice(0, 300) };
  }
}

/** The helper has newer files than the ones that run: Chrome takes them from the disk, if they are there. */
async function renew() {
  const onDisk = await (await fetch(chrome.runtime.getURL("config.js"))).text().catch(() => build);
  if (!onDisk.includes(build)) chrome.runtime.reload();
  await pause(NOTHING_NEW_MS);
}

const show = (on) => {
  void chrome.action.setBadgeText({ text: on ? "on" : "" });
  void chrome.action.setTitle({ title: on ? "IconSplitter: connected" : "IconSplitter is not running on this computer. Start it, then press here" });
};

/** The answer to the last task, kept until the helper has it, and the last task that arrived: when the line breaks, nothing is lost and nothing done twice. */
let done = null, last = null;
async function turn() {
  const task = await (await post("ask", { who, build, done, last }, ASK_MS)).json();
  done = null;
  if (task.id !== undefined) { last = task.id; done = await act(task); }
  if (task.renew === true) await renew();
}

let listening = false;
/** Asks and works for as long as the helper answers. Each call to Chrome keeps this worker awake for 30 s more. */
async function listen() {
  if (listening) return;
  listening = true;
  for (let missed = 0; missed < TRIES;) {
    show(missed === 0);
    try { await turn(); missed = 0; } catch { missed += 1; await pause(missed * 500); }
  }
  show(false); // the helper does not run: the clock asks again
  listening = false;
}

/** A page in the background has slow clocks; this one is not slowed down (steps.js). */
chrome.runtime.onMessage.addListener((message, _from, answer) => {
  setTimeout(answer, Math.min(Number(message?.wait) || 0, 1000));
  return true;
});
chrome.alarms.onAlarm.addListener(() => { void listen(); });
chrome.action.onClicked.addListener(() => { void listen(); });
chrome.runtime.onInstalled.addListener(() => { void listen(); });
chrome.runtime.onStartup.addListener(() => { void listen(); });
void chrome.alarms.create("listen", { periodInMinutes: 0.5 });
void listen();
