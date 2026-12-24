// fakehttp.ts — the stand-in Shutterstock as a real web page on this machine, for the
// end-to-end test in a real Chrome. Nothing here reaches Shutterstock.

import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { ShutterState } from "./fakestate.mjs";

/** `client` = fakeclient.mjs (the page's code is right) or lookalike.mjs (its picture is right). */
const htmlOf = (client: string, name: string) => `<!doctype html><meta charset="utf-8"><title>Not submitted</title><body></body><script type="module">
import { ${name} } from "/${client}";
const ask = async (what, body) => (await fetch("/api/" + what, { method: "POST", body: JSON.stringify(body) })).json();
const flags = await ask("flags", null);
await ${name}(window, { flags, load: (n) => ask("load", n), save: (f) => ask("save", f), submit: (ids) => ask("submit", ids), note: (what) => ask("note", what) }).open();
let seen = null; // the "person" of a test: reads the question for a while, then answers it
if (flags.ask !== undefined) setInterval(() => {
  const yes = document.querySelector('[data-testid="ask-yes"], .ask .ok');
  if (yes !== null && yes !== seen) { seen = yes; setTimeout(() => yes.click(), flags.personMs ?? 700); }
}, 50);
</script>`;

const answer = (site: ShutterState, url: string, body: any): unknown =>
  (url === "/api/flags" ? site.flags : url === "/api/load" ? site.load(body) : url === "/api/save" ? site.save(body) : url === "/api/note" ? site.notes.push(body) : site.submit(body));

async function bodyOf(req: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export async function serveFakeShutter(site: ShutterState, looks = false): Promise<{ origin: string; server: Server }> {
  const client = looks ? "lookalike.mjs" : "fakeclient.mjs";
  const script = readFileSync(`tests/fixtures/shutterweb/${client}`), html = htmlOf(client, looks ? "lookAlike" : "fakeShutter");
  const server = createServer((req, res) => {
    const url = (req.url ?? "/").split("?")[0];
    const send = (type: string, data: string | Buffer) => { res.writeHead(200, { "content-type": type }); res.end(data); };
    if (url === `/${client}`) return send("text/javascript", script);
    if (!url.startsWith("/api/")) return send("text/html; charset=utf-8", html);
    void bodyOf(req).then((body) => { send("application/json", JSON.stringify(answer(site, url, body))); });
  });
  await new Promise<void>((resolve) => { server.listen(0, "127.0.0.1", () => resolve()); });
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, server };
}
