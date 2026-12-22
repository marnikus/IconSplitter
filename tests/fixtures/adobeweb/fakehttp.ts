// fakehttp.ts — the stand-in Adobe site as a real web page on this machine, for
// the end-to-end test in a real Chrome. Nothing here reaches Adobe.

import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { FakeState } from "./fakestate.mjs";

const HTML = `<!doctype html><meta charset="utf-8"><title>New</title><body></body><script type="module">
import { fakeAdobe } from "/fakeclient.mjs";
const ask = async (what, body) => (await fetch("/api/" + what, { method: "POST", body: JSON.stringify(body) })).json();
const flags = await ask("flags", null);
const page = Number(new URLSearchParams(location.search).get("page") ?? 1);
await fakeAdobe(window, { flags, load: (n) => ask("load", n), save: (f) => ask("save", f), submit: (ids) => ask("submit", ids) }).open(page);
if (flags.cookieSignIn && document.querySelector('[data-t="header-signin-button"]')) setTimeout(async () => {
  await ask("signin", null); // the person signs in: one lasting cookie, one for as long as the browser lives
  document.cookie = "device=1; max-age=999999"; document.cookie = "session=1"; location.reload();
}, 300);
</script>`;

/** Every call of the page; a page without both sign-in cookies gets no files. */
function answer(site: FakeState, url: string, body: any, cookie: string): unknown {
  if (url === "/api/flags") return site.flags;
  if (url === "/api/signin") { site.flags.signIns = (site.flags.signIns ?? 0) + 1; return {}; }
  const signedIn = /device=1/.test(cookie) && /session=1/.test(cookie);
  if (url === "/api/load") return site.flags.cookieSignIn && !signedIn ? { signedOut: true } : site.load(body);
  return url === "/api/save" ? site.save(body) : site.submit(body);
}

async function bodyOf(req: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export async function serveFakeAdobe(site: FakeState): Promise<{ origin: string; server: Server }> {
  const client = readFileSync("tests/fixtures/adobeweb/fakeclient.mjs");
  const server = createServer((req, res) => {
    const url = (req.url ?? "/").split("?")[0];
    const send = (type: string, data: string | Buffer) => { res.writeHead(200, { "content-type": type }); res.end(data); };
    if (url === "/fakeclient.mjs") return send("text/javascript", client);
    if (!url.startsWith("/api/")) return send("text/html; charset=utf-8", HTML);
    void bodyOf(req).then((body) => {
      send("application/json", JSON.stringify(answer(site, url, body, req.headers.cookie ?? "")));
    });
  });
  await new Promise<void>((resolve) => { server.listen(0, "127.0.0.1", () => resolve()); });
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, server };
}
