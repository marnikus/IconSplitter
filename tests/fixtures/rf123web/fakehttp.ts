// fakehttp.ts — the stand-in 123RF as a real web page on this machine, for the end-to-end
// test in a real Chrome. Nothing here reaches 123RF.

import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Rf123State } from "./fakestate.mjs";
import { pastedPages } from "./localpage";

const HTML = `<!doctype html><meta charset="utf-8"><title>Manage Content</title><body></body><script type="module">
import { fakeRf123 } from "/fakeclient.mjs";
const ask = async (what, body = null) => (await fetch("/api/" + what, { method: "POST", body: JSON.stringify(body) })).json();
const { flags, pages, words } = await ask("setup");
let waiting = false;
const client = fakeRf123(window, {
  flags, pages, words, load: async (n) => { waiting = (await ask("waiting")).waiting; return ask("load", n); }, take: () => ask("take"), refresh: () => ask("refresh"), proceed: () => ask("proceed"),
  submit: (ids) => ask("submit", ids), waiting: () => waiting, note: (what) => ask("note", what),
});
await client.open();
let seen = null; // the "person" of a test: reads the question for a while, then answers it
if (flags.ask !== undefined) setInterval(() => {
  const yes = document.querySelector('[data-testid="ask-yes"]');
  if (yes !== null && yes !== seen) { seen = yes; setTimeout(() => yes.click(), flags.personMs ?? 700); }
}, 50);
</script>`;

function answer(site: Rf123State, what: string, body: any): unknown {
  const calls: Record<string, () => unknown> = {
    setup: () => ({ flags: site.flags, pages: pastedPages(), words: site.words }), waiting: () => ({ waiting: site.ftp.length > 0 }), load: () => site.load(body), take: () => site.take(),
    refresh: () => site.refresh(), proceed: () => site.proceed(), submit: () => site.submit(body), note: () => site.notes.push(body),
  };
  return calls[what]?.() ?? null;
}

async function bodyOf(req: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export async function serveFakeRf123(site: Rf123State): Promise<{ origin: string; server: Server }> {
  const script = readFileSync("tests/fixtures/rf123web/fakeclient.mjs");
  const server = createServer((req, res) => {
    const url = (req.url ?? "/").split("?")[0];
    const send = (type: string, data: string | Buffer) => { res.writeHead(200, { "content-type": type }); res.end(data); };
    if (url === "/fakeclient.mjs") return send("text/javascript", script);
    if (!url.startsWith("/api/")) return send("text/html; charset=utf-8", HTML);
    void bodyOf(req).then((body) => { send("application/json", JSON.stringify(answer(site, url.slice(5), body))); });
  });
  await new Promise<void>((resolve) => { server.listen(0, "127.0.0.1", () => resolve()); });
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, server };
}
