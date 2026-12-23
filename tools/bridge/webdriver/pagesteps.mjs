// pagesteps.mjs — runs a robot's steps inside its page. A step is a self-contained
// function `(kit, arg)`; it is shipped into the page as text, together with the
// stock's `pageKit` and the helpers it calls by name.

import { evaluate, navigate } from "./cdp.mjs";

/** One step as a self-contained page expression with its JSON argument. */
export function sourceOf(pageKit, helpers, fn, arg) {
  const shipped = helpers.map((f) => f.toString()).join("\n");
  return `(() => {\n${shipped}\nconst kit = (${pageKit.toString()})();\nreturn (${fn.toString()})(kit${arg === undefined ? "" : `, ${JSON.stringify(arg)}`});\n})()`;
}

/** A step that ran into a page load answers null: the flow reads again. */
const BETWEEN_PAGES = /context|navigated|cannot find|target closed/i;

/** `run(step, arg)` for one browser page; `source` turns a step into text. */
export function stepRunner(connection, sessionId, source) {
  return async (fn, arg) => {
    try {
      return await evaluate(connection, source(fn, arg), sessionId);
    } catch (err) {
      if (connection.closed === null && BETWEEN_PAGES.test(String(err?.message))) return null;
      throw err;
    }
  };
}

/** "Leave site? Changes may not be saved": the robot saves first, so leaving is right. */
export function leaveFreely(connection, sessionId) {
  connection.on("Page.javascriptDialogOpening", (_params, from) => {
    if (from === sessionId) void connection.send("Page.handleJavaScriptDialog", { accept: true }, sessionId).catch(() => null);
  });
}

/** The path the page shows now, "" when it is on another site. */
export async function pathOn(connection, sessionId, origin) {
  const at = await evaluate(connection, "location.origin + ' ' + location.pathname", sessionId).catch(() => "");
  const [here, path] = String(at).split(" ");
  return here === origin ? path : "";
}

/** Loads an address; a site that goes on to another page at once is no error. */
export async function load(connection, sessionId, url) {
  await navigate(connection, url, sessionId).catch((err) => {
    if (connection.closed !== null || !BETWEEN_PAGES.test(String(err?.message))) throw err;
  });
}
