// @vitest-environment happy-dom
// Creative Market through the plugin in the user's own Chrome (user, 2026-12-30): the line between helper and plugin,
// the plugin's files, and what the run sees when the plugin, its window or its page is not there. No browser here;
// the whole chain in a real one: creativeweb_plugin_e2e.test.ts.

import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { runInNewContext } from "node:vm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { pluginDir, pluginFiles, PLUGIN_ID, stepsScript, writePlugin } from "../tools/bridge/creativeweb/pluginfiles.mjs";
import { createPluginLink, type PluginAnswer, type PluginLink, type PluginTask } from "../tools/bridge/creativeweb/pluginlink.mjs";
import { NO_PLUGIN, openPluginWindow } from "../tools/bridge/creativeweb/pluginpage.mjs";
import { isPluginAsk, isPluginCall } from "../tools/bridge/creativeweb/pluginroutes.mjs";
import { createCreativeRuns } from "../tools/bridge/creativeweb/run.mjs";
import { parseStart } from "../tools/bridge/creativeweb/routes.mjs";
import { fakeProduct, FORM } from "./fixtures/creativeweb/fakestate.mjs";
import { FAST, localCreative } from "./fixtures/creativeweb/localpage";

const SITE = "https://creativemarket.com", HELPER = "http://127.0.0.1:47391";
const root = mkdtempSync(path.join(tmpdir(), "plugin-files-"));
afterAll(() => { rmSync(root, { recursive: true, force: true }); });
const pause = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** A plugin in a Chrome: asks, does what `act` says, and answers with its next question. */
function fakePlugin(link: PluginLink, who: string, act: (task: PluginTask) => PluginAnswer | Promise<PluginAnswer>) {
  const done: PluginTask[] = [];
  let on = true, leave = () => undefined as void;
  void (async () => {
    for (let last: { id: number } & PluginAnswer | null = null; on;) {
      const task = await link.ask({ who, done: last as never }, (tell) => { leave = tell; });
      last = null;
      if (task.id === undefined) { await pause(1); continue; }
      done.push(task);
      last = { id: task.id, ...await act(task) };
    }
  })();
  return { done, stop: () => { on = false; leave(); } };
}

describe("the line to the plugin", () => {
  it("holds the question until there is something to do; the next one brings the answer", async () => {
    const link = createPluginLink();
    const first = link.ask({ who: "a" }), sent = link.send({ what: "open", url: "x" });
    const task = await first;
    expect(task).toEqual({ id: task.id, what: "open", url: "x" });
    void link.ask({ who: "a", done: { id: task.id!, value: { tab: 7 } } });
    expect(await sent).toEqual({ value: { tab: 7 } });
  });

  it("gives one task after the other, in their order, and never one twice", async () => {
    const link = createPluginLink(), p = fakePlugin(link, "a", async ({ n }) => { await pause(5); return { value: n }; });
    const got = await Promise.all([1, 2, 3].map((n) => link.send({ what: "step", n })));
    expect([got.map((g) => g.value), p.done.map((t) => t.n)]).toEqual([[1, 2, 3], [1, 2, 3]]);
    p.stop();
  });

  it("lets a quiet question go before Chrome puts the plugin to sleep", async () => {
    expect(await createPluginLink({ holdMs: 20 }).ask({ who: "a" })).toEqual({});
  });

  it("knows whether it is there: asking, at work, between two questions, gone with its Chrome, or an older one", async () => {
    let now = 1000;
    const link = createPluginLink({ now: () => now, holdMs: 10 });
    expect([link.state(), await link.ready(1)]).toEqual(["away", false]);
    link.noteOld();
    expect(link.state()).toBe("old");
    let leave = () => undefined as void;
    const held = link.ask({ who: "a" }, (tell) => { leave = tell; });
    expect(link.state()).toBe("here");
    await held;
    expect(link.state()).toBe("here");
    now += 60_000;
    expect(link.state()).toBe("away");
    void link.ask({ who: "a" }, (tell) => { leave = tell; });
    leave();
    expect(link.state()).toBe("away");
  });

  it("a run belongs to one Chrome: a second one with the plugin gets nothing of it", async () => {
    const link = createPluginLink(), a = fakePlugin(link, "a", () => ({ value: "a" }));
    expect((await link.send({ what: "open" })).value).toBe("a");
    const b = fakePlugin(link, "b", () => ({ value: "b" }));
    expect((await Promise.all([1, 2, 3].map(() => link.send({ what: "step" })))).map((g) => g.value)).toEqual(["a", "a", "a"]);
    expect(b.done).toEqual([]);
    a.stop();
    await pause(5);
    expect(link.owned()).toBe(false);
    link.free();
    expect((await link.send({ what: "open" })).value).toBe("b");
    b.stop();
  });

  it("gives up when nobody takes a task, or its answer never comes", async () => {
    const link = createPluginLink({ clockMs: 30 });
    await expect(link.send({ what: "open" })).rejects.toThrow(/closed/);
    void link.ask({ who: "a" });
    await expect(link.send({ what: "step" }, 30)).rejects.toThrow(/closed/);
  });

  it("gives a task again that never arrived, and never one that did: Publish must not be pressed twice", async () => {
    const link = createPluginLink();
    let leave = () => undefined as void;
    const first = link.ask({ who: "a", last: null }, (tell) => { leave = tell; }), sent = link.send({ what: "step", name: "pressPublish" });
    const { id } = await first; // the line breaks right now: the plugin has not seen it
    leave();
    expect(await link.ask({ who: "a", last: null })).toMatchObject({ id, name: "pressPublish" });
    const next = link.ask({ who: "a", last: id });
    expect(await Promise.race([next, pause(20).then(() => "nothing")])).toBe("nothing");
    void link.ask({ who: "a", last: id, done: { id: id!, value: true } });
    expect(await sent).toEqual({ value: true });
    void link.ask({ who: "a", last: id, done: { id: id!, value: true } }); // told once more, for the plugin did not hear that it was heard
    expect(link.state()).toBe("here");
  });

  it("names a file by a word, for as long as it is wanted", () => {
    const link = createPluginLink(), word = link.offer("C:/box/a.zip");
    expect([link.fileOf(word), link.fileOf("C:/box/a.zip"), link.fileOf(undefined)]).toEqual(["C:/box/a.zip", null, null]);
    link.withdraw([word]);
    expect(link.fileOf(word)).toBeNull();
  });
});

describe("the plugin's own loop (worker.js)", () => {
  /** worker.js with a stand-in for Chrome and for the helper; `answers` = what each question gets, an Error = the line breaks. */
  function startWorker(answers: (object | Error)[]) {
    const asked: { done: unknown; last: unknown }[] = [], pressed: string[] = [], badges: string[] = [];
    const heard = { addListener: () => undefined }, chrome = {
      tabs: {}, windows: {}, alarms: { create: async () => undefined, onAlarm: heard }, runtime: { onMessage: heard, onInstalled: heard, onStartup: heard, reload: () => undefined, getURL: (name: string) => name },
      action: { onClicked: heard, setTitle: async () => undefined, setBadgeText: async ({ text }: { text: string }) => { badges.push(text); } },
      scripting: { executeScript: async ({ args }: { args: [string, unknown] }) => { pressed.push(args[0]); return [{ result: { value: "pressed" } }]; } },
    };
    const fetch = async (_url: string, init: { body: string }) => {
      const { done, last } = JSON.parse(init.body), answer = answers[asked.length];
      asked.push({ done, last });
      if (answer instanceof Error) throw answer;
      return answer === undefined ? new Promise(() => undefined) : { ok: true, json: async () => answer };
    };
    runInNewContext(pluginFiles(HELPER, SITE).files["worker.js"], {
      chrome, fetch, crypto: { randomUUID: () => "w" }, URL, AbortSignal, importScripts: () => undefined, ICONSPLITTER: { helper: HELPER, site: SITE, build: "b" },
      setTimeout: (done: () => void, ms: number) => { setTimeout(done, ms / 100); },
    });
    return { asked, pressed, badges };
  }
  const press = { id: 7, what: "step", tab: 1, name: "pressPublish", arg: null }, answer = { id: 7, value: "pressed" };

  it("asks again soon when a question fails, and keeps its answer until the helper has it", async () => {
    const { asked, pressed, badges } = startWorker([press, new TypeError("Failed to fetch"), new TypeError("Failed to fetch"), {}]);
    await vi.waitFor(() => { expect(asked).toHaveLength(5); });
    expect(asked).toEqual([{ done: null, last: null }, { done: answer, last: 7 }, { done: answer, last: 7 }, { done: answer, last: 7 }, { done: null, last: 7 }]);
    expect(pressed).toEqual(["pressPublish"]);
    expect(badges.at(-1)).toBe("on");
  });

  it("leaves it to its clock when the helper does not run, and says so", async () => {
    const { asked, badges } = startWorker(Array.from({ length: 40 }, () => new TypeError("Failed to fetch")));
    await pause(400);
    expect([asked.length > 2, asked.length < 10, badges.at(-1)]).toEqual([true, true, ""]);
  });
});

describe("the plugin's files", () => {
  const { files, build } = pluginFiles(HELPER, SITE), manifest = JSON.parse(files["manifest.json"]);

  it("may open the shop and ask this helper, and nothing else", () => {
    expect(manifest).toMatchObject({ manifest_version: 3, permissions: ["alarms", "scripting"], host_permissions: ["https://creativemarket.com/*", "http://127.0.0.1/*"] });
    expect([manifest.content_scripts, manifest.externally_connectable, manifest.web_accessible_resources]).toEqual([undefined, undefined, undefined]);
    expect(Object.keys(files).sort()).toEqual(["config.js", "manifest.json", "page.js", "steps.js", "worker.js"]);
    expect(PLUGIN_ID).toMatch(/^[a-p]{32}$/);
    expect(files["worker.js"]).not.toMatch(/\beval\(|new Function|cookies/);
  });

  it("say which set they are, so that an older plugin is known and renewed", () => {
    expect(files["config.js"]).toContain(build);
    expect(pluginFiles(HELPER, SITE).build).toBe(build);
    expect(pluginFiles("http://127.0.0.1:5000", SITE).build).not.toBe(build);
  });

  it("have the robot's own steps, and wait by the plugin's clock", () => {
    const script = stepsScript();
    for (const name of ["readPage", "pickOption", "writeTitle", "pasteDescription", "pressPublish", "addTags"]) expect(script).toContain(`${name}: `);
    expect(script.indexOf("const setTimeout = (done, ms) => { void chrome.runtime.sendMessage({ wait: ms })")).toBeGreaterThan(0);
    expect(() => new Function("chrome", script)).not.toThrow();
  });

  it("are written beside the library, only what differs; a helper on another port has its own place", () => {
    const dir = path.join(root, "chrome-plugin");
    writePlugin(dir, files);
    expect(readdirSync(dir).sort()).toEqual(Object.keys(files).sort());
    const before = statSync(path.join(dir, "steps.js")).mtimeMs;
    writeFileSync(path.join(dir, "worker.js"), "old");
    writePlugin(dir, files);
    expect([readFileSync(path.join(dir, "worker.js"), "utf8") === files["worker.js"], statSync(path.join(dir, "steps.js")).mtimeMs]).toEqual([true, before]);
    expect([pluginDir(47391, {}), pluginDir(5000, {}), pluginDir(47391, { CREATIVE_PLUGIN_DIR: dir })]).toEqual([path.join(homedir(), "IconSplitter", "chrome-plugin"), path.join(homedir(), "IconSplitter", "chrome-plugin-5000"), dir]);
  });

  it("the plugin's name opens its own two doors in the helper, no other", () => {
    const me = `chrome-extension://${PLUGIN_ID}`;
    expect([isPluginCall(me, "/creative-web/plugin/ask"), isPluginCall(me, "/library/status"), isPluginCall("chrome-extension://abc", "/creative-web/plugin/ask"), isPluginCall(undefined, "/creative-web/plugin/ask")]).toEqual([true, false, false, false]);
    expect([isPluginAsk("/creative-web/plugin/ask"), isPluginAsk("/creative-web/plugin/file"), isPluginAsk("/creative-web/start")]).toEqual([true, false, false]);
  });
});

describe("the run through the plugin", () => {
  const WANT = { products: [fakeProduct()], form: FORM, publish: true };
  const opened = async (link: PluginLink) => { const got = await openPluginWindow(link, location.origin); if (!got.ok) throw new Error(got.reason); return got; };

  /** The plugin with the stand-in page: a step by its name, as worker.js and steps.js do it. */
  async function pluginOver(flags = {}) {
    const { page, site, calls } = localCreative(flags), steps = await import("../tools/bridge/creativeweb/steps.mjs"), { addTags } = await import("../tools/bridge/creativeweb/tags.mjs");
    const all: Record<string, any> = { ...steps, addTags }, link = createPluginLink();
    const p = fakePlugin(link, "chrome", async (t: any) => {
      if (t.what === "open") { await page.open(); return { value: { tab: 5 } }; }
      if (t.what === "attach") return { value: await page.attach(t.selector.includes("gallery") ? "gallery" : "sale", t.files.map((f: any) => f.name)) };
      return { value: t.what === "step" ? await all[t.name](all.pageKit(), t.arg) : true };
    });
    return { link, p, site, calls };
  }

  it("makes a product with the very same steps, and publishes it", async () => {
    const { link, p, site } = await pluginOver();
    const runs = createCreativeRuns({ open: () => openPluginWindow(link, location.origin), timing: FAST });
    const run = runs.start({ ...WANT, by: "plugin" });
    if (!run.ok) throw new Error("not started");
    expect(await run.finished).toMatchObject({ ok: true, products: [{ state: "published" }] });
    expect(site.published).toHaveLength(1);
    // The first picture, the ZIP, the second picture; nothing can ask for them afterwards.
    const files = p.done.filter((t) => t.what === "attach").flatMap((t: any) => t.files);
    expect(files.map((f) => [f.type, link.fileOf(f.word)])).toEqual([["image/jpeg", null], ["application/x-zip-compressed", null], ["image/jpeg", null]]);
    p.stop();
  });

  it("Cancel does not wait for a slow Chrome, and nothing is pressed after it", async () => {
    const link = createPluginLink(), pressed: string[] = [];
    let slow = (_: PluginAnswer) => undefined as void;
    const p = fakePlugin(link, "a", (t) => { pressed.push(t.what === "step" ? String(t.name) : t.what!); return t.what === "open" ? { value: { tab: 5 } } : new Promise((resolve) => { slow = resolve; }); });
    const runs = createCreativeRuns({ open: () => openPluginWindow(link, location.origin), timing: FAST }), run = runs.start({ ...WANT, by: "plugin" });
    if (!run.ok) throw new Error("not started");
    await vi.waitFor(() => { expect(pressed).toEqual(["open", "readPage"]); });
    runs.cancel(run.runId);
    expect(await Promise.race([run.finished, pause(500).then(() => "still at it")])).toMatchObject({ ok: false, code: "cancelled" });
    // A press that waited for its turn goes with the run it belonged to.
    const late = link.send({ what: "step", name: "pressPublish" });
    link.drop();
    await expect(late).rejects.toThrow(/closed/);
    slow({ value: null });
    await pause(20);
    expect(pressed).toEqual(["open", "readPage"]);
    p.stop();
  });

  it("says what to do when the plugin is not there", async () => {
    expect(await openPluginWindow(createPluginLink({ clockMs: 5 }), SITE)).toEqual({ ok: false, code: "browser", reason: NO_PLUGIN });
  });

  it("a closed window ends the run, a page between two loads is read again, another site is the person's turn", async () => {
    const answers: PluginAnswer[] = [{ value: { tab: 5 } }, { wrong: "Frame with ID 0 was removed." }, { wrong: "Cannot access contents of the page. Extension manifest must request permission to access the respective host." }, { wrong: "Frame with ID 0 is showing error page" }, { wrong: "page: kit is broken" }, { wrong: "No tab with id: 5." }];
    const link = createPluginLink(), p = fakePlugin(link, "a", () => answers.shift() ?? { value: true }), got = await opened(link);
    await got.page.open();
    expect(got.closed?.()).toBe(false);
    expect(await got.page.read()).toBeNull();
    expect(await got.page.read()).toMatchObject({ onSite: false, editor: false, signedIn: false });
    expect(await got.page.read()).toMatchObject({ onSite: false });
    await expect(got.page.read()).rejects.toThrow("page: kit is broken");
    await expect(got.page.read()).rejects.toThrow("the browser window was closed");
    expect(got.closed?.()).toBe(true);
    p.stop();
  });

  it("changing from one way to the other never works in the other's window", async () => {
    const opens: string[] = [], close = vi.fn();
    const runs = createCreativeRuns({ timing: FAST, open: async (want) => { opens.push(want.by ?? "window"); return { ok: true, page: localCreative().page, close, closed: () => false }; } });
    for (const by of ["window", "window", "plugin", "plugin", "window"] as const) {
      const run = runs.start({ ...WANT, by });
      if (!run.ok) throw new Error("not started");
      await run.finished;
    }
    expect([opens, close.mock.calls.length]).toEqual([["window", "plugin", "window"], 2]);
  });

  it("the request names the way; one that names none is the robot's own window", () => {
    const wayOf = (more: object) => { const got = parseStart(JSON.stringify({ products: [{ ...fakeProduct(), files: { sale: "s", previews: ["p"] } }], form: FORM, ...more }), String); return got.ok ? got.want.by : got.reason; };
    expect([wayOf({}), wayOf({ by: "plugin" }), wayOf({ by: "else" })]).toEqual(["window", "plugin", "window"]);
  });
});
