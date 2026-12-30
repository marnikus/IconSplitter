// pluginfiles.mjs — the folder Chrome loads the plugin from (docs/current/sor/stock-upload-creative-plugin.md). The helper
// writes it itself, on this computer, so it always fits the helper that runs: the steps in the page are those of
// steps.mjs and tags.mjs, word for word. The plugin may open Creative Market and ask this helper, nothing else.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as steps from "./steps.mjs";
import { addTags } from "./tags.mjs";

/** The public half of a key nobody has the other half of: it only gives the plugin the same name on every computer. */
const KEY = "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAzwd5aeNqfMZM5P3wMpecj+gfDxvpwuBEf00rr4dYMouuXtc1RZdYavu7Q6WoCXOTX4w4lNGnp6o+s7QnDckK5opkp1v5d+pMLG4Fit0LpGqc9M7zvpJgb9A29w+4oOvRfGDGvWm0NE55lPmnu+osVRzA/4LObHHq2d/z8QufJLj2RcYd6ax72+DsYfOsBSYZbYSGPXPJJdyIXjs1EHNgYhcchYLCwG0mXudMN3rxgr9m+qk1G/h98k8x0I+el/W/ugjnTaaVhiXbW78aPEOgOxWecnUay3Pxtf21SWyfJy7MptS73Lb5kNXXQPLCU3hc5nJl4Tz6l+Pcb+316KViHwIDAQAB";
const HOME_PORT = 47391;
const OWN = path.join(path.dirname(fileURLToPath(import.meta.url)), "plugin");

/** How Chrome names it: from its key. */
export const PLUGIN_ID = [...createHash("sha256").update(Buffer.from(KEY, "base64")).digest("hex").slice(0, 32)].map((c) => String.fromCharCode(97 + Number.parseInt(c, 16))).join("");
export const PLUGIN_ORIGIN = `chrome-extension://${PLUGIN_ID}`;

const manifestOf = (helper, site) => JSON.stringify({
  manifest_version: 3, name: "IconSplitter for Creative Market", version: "1.0", key: KEY, minimum_chrome_version: "140",
  description: "Makes the products of IconSplitter in your shop on Creative Market, in a window of its own, when the app on this computer asks for it.",
  // Two addresses: the shop, and the app's helper on this computer. A pattern has no port: worker.js asks the helper's only.
  permissions: ["alarms", "scripting"], host_permissions: [`${site.replace(/:\d+$/, "")}/*`, `${helper.replace(/:\d+$/, "")}/*`],
  background: { service_worker: "worker.js" }, action: { default_title: "IconSplitter" },
}, null, 2);

/** What runs inside the page besides the steps themselves. */
const { pageKit, READ_HELPERS, ...named } = steps;
const STEPS = [...Object.values(named), addTags];

/** The robot's steps as one script. Their waits go through the worker: a page in the background has slow clocks. */
export function stepsScript() {
  return `globalThis.iconSplitterSteps = (() => {
const setTimeout = (done, ms) => { void chrome.runtime.sendMessage({ wait: ms }).then(done, done); };
${READ_HELPERS.map(String).join("\n")}
const kit = (${pageKit})();
const steps = {
${STEPS.map((step) => `${step.name}: ${step}`).join(",\n")}
};
return (name, arg) => (arg === null ? steps[name](kit) : steps[name](kit, arg));
})();
`;
}

/** Every file by its name, and the mark of this very set: the plugin tells it, so an older one is known. */
export function pluginFiles(helper, site) {
  const files = { "manifest.json": manifestOf(helper, site), "steps.js": stepsScript() };
  for (const name of ["worker.js", "page.js"]) files[name] = readFileSync(path.join(OWN, name), "utf8").replace(/\r\n/g, "\n");
  const build = createHash("sha256").update(JSON.stringify([files, helper, site])).digest("hex").slice(0, 16);
  files["config.js"] = `globalThis.ICONSPLITTER = ${JSON.stringify({ helper, site, build })};\n`;
  return { files, build };
}

/** Beside the library; a second helper on another port has a folder of its own. */
export function pluginDir(port, env = process.env) {
  return env.CREATIVE_PLUGIN_DIR ? path.resolve(env.CREATIVE_PLUGIN_DIR) : path.join(homedir(), "IconSplitter", port === HOME_PORT ? "chrome-plugin" : `chrome-plugin-${port}`);
}

/** Writes what differs; config.js last, for it says that the rest is there. */
export function writePlugin(dir, files) {
  mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(dir, name);
    if (!existsSync(file) || readFileSync(file, "utf8") !== text) writeFileSync(file, text);
  }
}
