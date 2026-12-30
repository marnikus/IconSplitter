// routes.mjs — loopback routes of the Creative Market run (2026-12-26):
//   POST /creative-web/file?name=…   the bytes of one file  → { file }: the word it is named by in the start
//   POST /creative-web/start   { products, form, publish, by: "window" | "plugin" }  → { runId } at once
//   GET  /creative-web/progress?runId=…   the live progress and, at the end, the result
//   POST /creative-web/cancel { runId } · /creative-web/show · /creative-web/close
//   /creative-web/plugin/…   the plugin in the user's Chrome (pluginroutes.mjs)
// The helper's log sees neither titles nor file names (../webdriver/runroutes.mjs; it cuts the address at "?").

import { parsedBody, runRoutes } from "../webdriver/runroutes.mjs";
import { openCreativeBrowser } from "./browser.mjs";
import { createFileBox } from "./files.mjs";
import { createPluginLink } from "./pluginlink.mjs";
import { openPluginWindow } from "./pluginpage.mjs";
import { isPluginRoute, pluginRoutes, siteOrigin } from "./pluginroutes.mjs";
import { createCreativeRuns } from "./run.mjs";

export { creativeWebHealth } from "./browser.mjs";
export { isPluginAsk, isPluginCall } from "./pluginroutes.mjs";

const MAX_BODY = 4 * 1024 * 1024;
const MAX_PRODUCTS = 100;
const MAX_TAGS = 60;
const MAX_PREVIEWS = 10;
/** How often the page is read; the end-to-end test asks faster, and its page needs no long waits. */
const pollMs = Number(process.env.CREATIVE_WEB_POLL_MS);
const timing = () => ({ pollMs, stepMs: pollMs * 100, pasteMs: pollMs * 15, saveMs: pollMs * 100, uploadMs: pollMs * 400, tagMs: pollMs * 15, arriveMs: pollMs * 40, pictureMs: pollMs * 200, againMs: pollMs * 10, firstMs: pollMs * 100, settleMs: pollMs * 10, lostMs: pollMs * 200, reopenMs: pollMs * 60 });
const box = createFileBox();
const link = createPluginLink();
const runs = createCreativeRuns({ open: ({ by }) => (by === "plugin" ? openPluginWindow(link, siteOrigin()) : openCreativeBrowser()), done: box.clear, timing: pollMs > 0 ? timing() : {} });

export const creativeWebBusy = () => runs.holds();

const text = (raw, max) => (typeof raw === "string" && raw.trim() !== "" && raw.length <= max ? raw.trim() : null);
const texts = (raw, count, max) => (Array.isArray(raw) && raw.length > 0 && raw.length <= count && raw.every((t) => text(t, max) !== null) ? raw.map((t) => t.trim()) : null);
const price = (raw) => (Number.isInteger(raw) && raw > 0 && raw < 100_000 ? raw : null);
const complete = (fields) => (Object.values(fields).includes(null) ? null : fields);

function pricesOf(raw) {
  const found = raw !== null && typeof raw === "object" ? Object.entries(raw).map(([name, value]) => [text(name, 60), price(value)]) : [];
  return found.length > 0 && !found.flat().includes(null) ? Object.fromEntries(found) : null;
}

/** `shared` = the prices of a page of before 2026-12-30: one for all. */
function productOf(raw, pathOf, shared) {
  const seo = complete({ title: text(raw?.seo?.title, 200), description: text(raw?.seo?.description, 1000) });
  const shown = Array.isArray(raw?.files?.previews) ? raw.files.previews.map((word) => pathOf(word)) : [];
  const files = complete({ sale: pathOf(raw?.files?.sale), previews: shown.length > 0 && shown.length <= MAX_PREVIEWS && !shown.includes(null) ? shown : null });
  return complete({
    id: text(raw?.id, 400), title: text(raw?.title, 300), paragraphs: texts(raw?.paragraphs, 20, 5000), tags: texts(raw?.tags, MAX_TAGS, 100),
    seo, size: text(raw?.size, 40), prices: raw?.prices === undefined ? shared : pricesOf(raw.prices), files,
  });
}

function formOf(raw) {
  return complete({
    category: text(raw?.category, 60), subcategory: text(raw?.subcategory, 60), dpi: price(raw?.dpi), properties: texts(raw?.properties, 20, 60),
    // The site wants an answer, and it is the seller's to give: never one of our own.
    ai: typeof raw?.ai === "boolean" ? raw.ai : null,
  });
}

/** What a request may ask for, or why it is refused. `pathOf(word)` = the file handed over before. */
export function parseStart(body, pathOf = box.pathOf) {
  const refuse = (reason) => ({ ok: false, reason });
  const raw = parsedBody(body);
  if (raw === null) return refuse("the request body is not a JSON object");
  if (!Array.isArray(raw.products) || raw.products.length === 0 || raw.products.length > MAX_PRODUCTS) return refuse(`a run makes 1 to ${MAX_PRODUCTS} products`);
  const form = formOf(raw.form);
  if (form === null) return refuse("an answer of the product form is missing");
  const products = raw.products.map((product) => productOf(product, pathOf, pricesOf(raw.form.prices)));
  const lacking = products.indexOf(null);
  if (lacking >= 0) return refuse(`product ${lacking + 1} has no title, description, keywords, prices or files`);
  return { ok: true, want: { products, form, publish: raw.publish === true, by: raw.by === "plugin" ? "plugin" : "window" } };
}

const plugin = pluginRoutes(link);
const answer = runRoutes(runs, "/creative-web/", { start: parseStart }, MAX_BODY);

async function takeFile(req, res, { readBinaryBody, json, maxFile }) {
  if (runs.busy()) return json(res, 409, { ok: false, code: "busy", reason: "a Creative Market run is already working — wait for it, or cancel it" });
  const data = await readBinaryBody(req, maxFile);
  if (data === null) return json(res, 413, { ok: false, reason: "the file is larger than the helper takes" });
  const name = new URL(String(req.url ?? "/"), "http://127.0.0.1").searchParams.get("name");
  const file = data.length === 0 ? null : box.put(name, data);
  return file === null ? json(res, 400, { ok: false, reason: "the file is empty or has no name" }) : json(res, 200, { ok: true, file });
}

export function handleCreativeWeb(req, res, url, tools) {
  if (isPluginRoute(url)) return plugin(req, res, url, tools);
  return req.method === "POST" && url === "/creative-web/file" ? takeFile(req, res, tools) : answer(req, res, url, tools);
}
