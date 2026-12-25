// startorder.mjs — a build may only leave the bundler when the saved state is opened before the app (2026-12-25,
// docs/current/sor/state-database.md). In the one-file page every file is loaded at once, in the order the bundler
// wrote them; a store that stands above src/storageopen.ts reads nothing, starts empty, and its next save wipes what
// the database has. That happened from 2026-12-24 to 25. A refused build leaves the page before it in use.

const OPEN = "src/storageopen.ts";
const slashed = (id) => id.replace(/\\/g, "/");
const isApp = (id) => /\/src\/.+\.tsx?$/.test(slashed(id));
const short = (id) => slashed(id).replace(/^.*\/src\//, "src/");

/** The opener and everything it is made of: what has to run before it. */
function partsOf(id, importsOf, found = new Set()) {
  if (found.has(id)) return found;
  found.add(id);
  for (const next of importsOf(id)) partsOf(next, importsOf, found);
  return found;
}

/** The app's files that would run before the saved state is there; null = nothing in this page opens it. */
export function tooEarly(order, importsOf) {
  const at = order.findIndex((id) => slashed(id).endsWith(`/${OPEN}`));
  if (at < 0) return null;
  const needed = partsOf(order[at], importsOf);
  return order.slice(0, at).filter((id) => isApp(id) && !needed.has(id));
}

function refusal(early) {
  if (early === null) return `the page never opens the saved state: src/main.tsx has to import ./${OPEN.slice(4, -3)} first`;
  return `${early.length} file(s) of the app would run before the saved state is there and lose it: ${early.slice(0, 5).map(short).join(", ")}`;
}

export function startOrderPlugin() {
  return {
    name: "iconsplitter-start-order",
    apply: "build",
    generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk" || !chunk.isEntry) continue;
        const early = tooEarly(chunk.moduleIds, (id) => this.getModuleInfo(id)?.importedIds ?? []);
        if (early === null || early.length > 0) this.error(refusal(early));
      }
    },
  };
}
