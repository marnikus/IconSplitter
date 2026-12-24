// tools/bridge/library/autobackup.mjs — one complete copy of the database a day, by itself (2026-12-24,
// docs/current/sor/state-database.md): settings, histories and templates are nowhere else any more, so one
// damaged file must not be the end of them. The copies are in `backups/` beside the database, where
// 💾 Back up now puts its own; only the automatic ones (their name says so) are ever taken away again.
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";

/** How many days back. */
export const AUTO_KEEP = 7;

const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const done = new Map();

/** Called often, works once a day per database. A copy that cannot be made never stops the app; it is tried again next time. */
export function backUpToday(lib, say = console.warn) {
  const today = day();
  if (done.get(lib.path) === today) return;
  const name = path.basename(lib.path).replace(/\.[^.]+$/, ""), folder = path.join(path.dirname(lib.path), "backups");
  const to = path.join(folder, `${name} auto ${today}.sqlite`);
  try {
    if (path.basename(path.dirname(lib.path)) === "backups") return; // looking into a back-up makes no copies of it
    if (!existsSync(to)) { mkdirSync(folder, { recursive: true }); lib.backup(to); }
    const autos = readdirSync(folder).filter((f) => f.startsWith(`${name} auto `) && /^\d{4}-\d{2}-\d{2}\.sqlite$/.test(f.slice(name.length + 6))).sort();
    for (const old of autos.slice(0, -AUTO_KEEP)) rmSync(path.join(folder, old), { force: true });
    done.set(lib.path, today);
  } catch (err) {
    say(`the daily back-up of the database was not made: ${err instanceof Error ? err.message : "unknown error"}`);
  }
}

/** Tests: a helper that was started anew. */
export const forgetBackups = () => done.clear();
