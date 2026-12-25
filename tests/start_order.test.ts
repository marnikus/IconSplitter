// @vitest-environment node
// start_order.test.ts — the saved state is there before any store of the app reads it (2026-12-25). In the finished
// one-file page this depends on where the bundler puts the files: with the `await` in main.tsx itself it put the whole
// app BEFORE it, so the row badges and the upload history started empty and their next save wiped the database's.
// The real main.tsx is bundled here with a small stand-in for the app, and the page's script is run.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { build } from "vite";
import { startOrderPlugin } from "../tools/startorder.mjs";

const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

const STAND_INS: Record<string, string> = {
  "index.html": `<div id="root"></div><script type="module" src="/src/main.tsx"></script>`,
  "src/index.css": "",
  "src/state/safestorage.ts": `const log = globalThis as unknown as { did: string[] };
    export function holdKeyStorage() { log.did.push("held"); }
    export const readKey = (key: string) => { log.did.push("read " + key); return key; };`,
  "src/ui/storagegate.ts": `export async function openStorage() { await new Promise((r) => { setTimeout(r, 5); }); (globalThis as unknown as { did: string[] }).did.push("open"); }`,
  "src/store.ts": `import { readKey } from "./state/safestorage"; export const badges = readKey("badges");`,
  "src/start.tsx": `import { badges } from "./store"; export function startApp() { (globalThis as unknown as { did: string[] }).did.push("app with " + badges); }`,
};

function project(main?: string): string {
  const root = mkdtempSync(path.join(os.tmpdir(), "start-order-"));
  dirs.push(root);
  for (const [file, text] of Object.entries(STAND_INS)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  }
  copyFileSync("src/storageopen.ts", path.join(root, "src/storageopen.ts"));
  if (main === undefined) copyFileSync("src/main.tsx", path.join(root, "src/main.tsx"));
  else writeFileSync(path.join(root, "src/main.tsx"), main);
  return root;
}

const bundle = (root: string) => build({
  root, configFile: false, logLevel: "silent", plugins: [startOrderPlugin()],
  build: { target: "esnext", rollupOptions: { output: { inlineDynamicImports: true } } },
});

it("the page opens the saved state first, then every store reads, then the app starts", async () => {
  const root = project();
  await bundle(root);
  const script = readdirSync(path.join(root, "dist/assets")).find((f) => f.endsWith(".js"))!;
  writeFileSync(path.join(root, "run.mjs"), `globalThis.did = []; globalThis.document = { getElementById: () => ({}), createElement: () => ({ relList: { supports: () => true } }) };
    await import("./dist/assets/${script}"); await new Promise((r) => { setTimeout(r, 20); }); console.log(JSON.stringify(did));`);
  const did = JSON.parse(execFileSync(process.execPath, ["run.mjs"], { cwd: root, encoding: "utf8" })) as string[];
  expect(did).toEqual(["held", "open", "read badges", "app with badges"]);
});

const LATER = `void import("./start").then(({ startApp }) => startApp());`;

it("a page whose stores would read too early is not built at all: the one before it stays in use", async () => {
  await expect(bundle(project(`import "./store"; import "./storageopen"; ${LATER}`))).rejects.toThrow(/before the saved state is there.*: src\/store\.ts/s);
  // as it was until 2026-12-25: the await in main.tsx itself, so the whole app stood above it
  const old = `import { openStorage } from "./ui/storagegate"; await openStorage(); ${LATER}`;
  await expect(bundle(project(old))).rejects.toThrow(/never opens the saved state/);
});

it("the app's own build is guarded", async () => {
  const { readFileSync } = await import("node:fs");
  expect(readFileSync("vite.config.ts", "utf8")).toContain("startOrderPlugin()");
});
