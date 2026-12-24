// storagegate.ts — the page before the app (2026-12-24, docs/current/sor/state-database.md).
// Settings, presets and histories are in the library database: the app is not
// opened before they are there, or it would show — and save — its defaults over
// them. A helper that is just starting is waited for without a word; after a
// moment the page says what it waits for, and goes on by itself. Plain DOM:
// nothing of the app may be loaded yet.
import { attachDatabase, type Attached } from "../state/dbattach";
import { openWithout } from "../state/dbstate";

export interface GateTimes { againMs?: number; sayAfterMs?: number }

const wait = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });

function line(tag: "h1" | "p" | "button", text: string, id: string): HTMLElement {
  const el = document.createElement(tag);
  el.textContent = text;
  el.dataset.testid = id;
  return el;
}

/** What is waited for, and the way around it. `without` is called when the user takes it. */
function gate(root: HTMLElement, without: () => void): (got: Attached | null) => void {
  const box = document.createElement("section");
  box.className = "storage-gate";
  box.dataset.testid = "storage-gate";
  box.setAttribute("role", "status");
  const why = line("p", "", "storage-gate-why"), where = line("p", "", "storage-gate-where");
  const button = line("button", "Open without it", "storage-gate-without");
  button.className = "svg-btn";
  button.title = "You see the app with its defaults, and nothing you change is saved";
  button.addEventListener("click", without);
  box.append(line("h1", "Waiting for the database", "storage-gate-title"), where,
    line("p", "Start run_ftp_bridge.bat (or leave it running) — this page goes on by itself.", "storage-gate-how"), why, button);
  return (got) => {
    if (got?.state === "waiting") {
      where.textContent = `Your settings, presets, templates and histories are in ${got.path}`;
      why.textContent = `Now: ${got.reason}`;
    }
    if (!box.isConnected) root.replaceChildren(box);
  };
}

/** May the app be opened with this answer? `around`: the user does not want to wait for the database. */
function opens(got: Attached, around: boolean): boolean {
  if (got.state === "browser") openWithout("browser", got.reason);
  else if (got.state === "waiting" && around) openWithout("memory", got.reason);
  else return got.state === "database";
  return true;
}

/** Comes back when the app may be opened: the storage is decided. */
export async function openStorage(root: HTMLElement, { againMs = 1000, sayAfterMs = 1500 }: GateTimes = {}): Promise<void> {
  let around = false, last: Attached | null = null;
  const show = gate(root, () => { around = true; });
  const say = setTimeout(() => show(last), sayAfterMs);
  try {
    for (;;) {
      last = await attachDatabase();
      if (opens(last, around)) return;
      if (root.childElementCount > 0) show(last);
      await wait(againMs);
    }
  } finally {
    clearTimeout(say);
    root.replaceChildren();
  }
}
