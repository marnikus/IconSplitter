// fakestate.mjs — the server side of the stand-in Shutterstock: the files not submitted
// yet, what each still misses, and what the test wants to go wrong. Nothing here reaches Shutterstock.

export const CATEGORIES = ["Abstract", "Animals/Wildlife", "Business/Finance", "Objects", "Signs/Symbols", "Technology"];

export function fakeUpload(n, patch = {}) {
  const rank = String(n).padStart(3, "0");
  return { id: String(4000000000 + n), name: `Icon_number_${rank}_on_white.eps`, description: "", keywords: [], category: "", imageType: "illustration", commercial: true, ...patch };
}

export const fakeUploads = (count, patchOf = () => ({})) => Array.from({ length: count }, (_, k) => fakeUpload(k + 1, patchOf(k + 1)));

/** What the app sends for these files. */
export const textsFor = (files, patchOf = () => ({})) => files.map((f) => ({
  name: f.name.replace(/^\d{4}-/, ""), description: `A title of five words ${f.name.slice(12, 15)}`,
  keywords: ["icon", "vector", "line", "web", "sign", "symbol", "design", `tag${f.name.slice(12, 15)}`], ...patchOf(f),
}));

const isReady = (f) => f.description.split(/\s+/).filter(Boolean).length >= 5 && f.keywords.length >= 7 && f.category !== "";

export function createShutterState(files, flags = {}) {
  let leaving = []; // sent, but still shown for a few loads
  const site = {
    files: [...files], flags, submits: [], saves: 0, loads: 0, notes: [],
    load(n) {
      site.loads += 1;
      if ((flags.signedOutLoads ?? 0) >= site.loads) return { signedOut: true };
      if ((flags.homeLoads ?? 0) >= site.loads) return { home: true };
      const size = flags.pageSize ?? 100;
      leaving = leaving.slice(flags.leaving ?? 0);
      const files = [...leaving, ...site.files];
      return { files: files.slice((n - 1) * size, n * size).map((f) => ({ ...f, attention: !isReady(f) || (flags.neverReady ?? []).includes(f.name) })), images: files.length, pending: (flags.pending ?? 0) + site.submits.flat().length, of: Math.max(1, Math.ceil(files.length / size)) };
    },
    save(draft) {
      site.saves += 1;
      if (flags.deadSave) return { ok: false };
      site.files = site.files.map((f) => (f.id === draft.id ? { ...f, ...draft } : f));
      return { ok: true };
    },
    submit(ids) {
      const gone = site.files.filter((f) => ids.includes(f.id) && !(flags.refuse ?? []).includes(f.name));
      site.submits.push(gone);
      if (flags.leaving !== undefined) leaving = gone;
      site.files = site.files.filter((f) => !gone.includes(f));
      return { notice: gone.length < ids.length ? flags.notice ?? "" : "" };
    },
  };
  return site;
}
