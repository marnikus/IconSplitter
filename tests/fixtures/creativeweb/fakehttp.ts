// fakehttp.ts — the stand-in Creative Market as a real web page on this machine, for the end-to-end test in a
// real Chrome. Nothing here reaches Creative Market.

import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { CreativeState } from "./fakestate.mjs";
import { editorHtml } from "./localpage";

const HTML = `<!doctype html><meta charset="utf-8"><title>Add Product</title><body></body><script type="module">
import { fakeCreative } from "/fakeclient.mjs";
const ask = async (what, body = null) => (await fetch("/api/" + what, { method: "POST", body: JSON.stringify(body) })).json();
const { flags, html } = await ask("setup");
const client = fakeCreative(window, { html, flags, api: {
  note: (what) => { void ask("note", what); }, tags: (query) => ask("tags", query), save: (product) => ask("save", product), publish: (product) => ask("publish", product),
  file: async (kind, file) => ask("file", { kind, name: file.name, size: (await file.arrayBuffer()).byteLength }),
} });
client.open();
let seen = null; // the "person" of a test: reads the question for a while, then answers it
if (flags.ask !== undefined) setInterval(() => {
  const yes = document.querySelector('[data-testid="ask-yes"]');
  if (yes !== null && yes !== seen) { seen = yes; setTimeout(() => yes.click(), flags.personMs ?? 500); }
}, 50);
</script>`;

function answer(site: CreativeState, what: string, body: any): unknown {
  const calls: Record<string, () => unknown> = {
    setup: () => ({ flags: site.flags, html: editorHtml() }), note: () => site.notes.push(body), tags: () => site.tags(body), file: () => site.file(body.kind, body),
    save: () => site.save(body), publish: () => site.publish(body),
  };
  return calls[what]?.() ?? null;
}

async function bodyOf(req: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export async function serveFakeCreative(site: CreativeState): Promise<{ origin: string; server: Server }> {
  const script = readFileSync("tests/fixtures/creativeweb/fakeclient.mjs");
  const server = createServer((req, res) => {
    const url = (req.url ?? "/").split("?")[0];
    const send = (type: string, data: string | Buffer) => { res.writeHead(200, { "content-type": type }); res.end(data); };
    if (url.startsWith("/picture/")) return send("image/gif", Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64"));
    if (url === "/fakeclient.mjs") return send("text/javascript", script);
    if (!url.startsWith("/api/")) return send("text/html; charset=utf-8", HTML);
    void bodyOf(req).then((body) => { send("application/json", JSON.stringify(answer(site, url.slice(5), body))); });
  });
  await new Promise<void>((resolve) => { server.listen(0, "127.0.0.1", () => resolve()); });
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, server };
}
