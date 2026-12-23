// fakehttp.ts — the stand-in Shutterstock as a real web page on this machine, for the
// end-to-end test in a real Chrome. Nothing here reaches Shutterstock.

import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { ShutterState } from "./fakestate.mjs";

const HTML = `<!doctype html><meta charset="utf-8"><title>Not submitted</title><body></body><script type="module">
import { fakeShutter } from "/fakeclient.mjs";
const ask = async (what, body) => (await fetch("/api/" + what, { method: "POST", body: JSON.stringify(body) })).json();
const flags = await ask("flags", null);
await fakeShutter(window, { flags, load: (n) => ask("load", n), save: (f) => ask("save", f), submit: (ids) => ask("submit", ids) }).open();
if (flags.ask !== undefined) setInterval(() => document.querySelector('[data-testid="ask-yes"]')?.click(), flags.personMs ?? 700); // the "person" of a test
</script>`;

const answer = (site: ShutterState, url: string, body: any): unknown =>
  (url === "/api/flags" ? site.flags : url === "/api/load" ? site.load(body) : url === "/api/save" ? site.save(body) : site.submit(body));

async function bodyOf(req: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export async function serveFakeShutter(site: ShutterState): Promise<{ origin: string; server: Server }> {
  const script = readFileSync("tests/fixtures/shutterweb/fakeclient.mjs");
  const server = createServer((req, res) => {
    const url = (req.url ?? "/").split("?")[0];
    const send = (type: string, data: string | Buffer) => { res.writeHead(200, { "content-type": type }); res.end(data); };
    if (url === "/fakeclient.mjs") return send("text/javascript", script);
    if (!url.startsWith("/api/")) return send("text/html; charset=utf-8", HTML);
    void bodyOf(req).then((body) => { send("application/json", JSON.stringify(answer(site, url, body))); });
  });
  await new Promise<void>((resolve) => { server.listen(0, "127.0.0.1", () => resolve()); });
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, server };
}
