// fakestate.mjs — the server side of the stand-in 123RF: its FTP folder, tab Draft, and what
// the test wants to go wrong. Nothing here reaches 123RF.

export const fakeFile = (n, patch = {}) => ({ id: `author2612${String(n).padStart(5, "0")}`, name: `${String(n).padStart(4, "0")}-Icon_set_number_${String(n).padStart(3, "0")}`, complete: true, ...patch });
export const fakeFiles = (count, from = 1, patchOf = () => ({})) => Array.from({ length: count }, (_, k) => fakeFile(from + k, patchOf(from + k)));

/** What the app's upload history says about these files: an EPS and a JPG of each. */
export const sentFor = (files, at = 1000) => files.flatMap((f) => ["eps", "jpg"].map((ext) => ({ name: `${f.name}.${ext}`, at })));

export function createRf123State({ ftp = [], draft = [] } = {}, flags = {}) {
  let coming = [...(flags.underway ?? [])], wait = flags.arriveLoads ?? 1, looks = 0;
  const isSlow = (file) => flags.inWork?.names.includes(file.name) === true;
  const words = { completed: "Completed", total: "Total: # files", submit: "Submit (#) Photos", ...flags.words };
  const site = {
    words, ftp: [...ftp], draft: [...draft], listed: [], refused: [], working: [], pending: flags.pending ?? 0, flags, loads: 0, submits: [], notes: [], terms: 0, slowed: 0,
    load(n) {
      site.loads += 1;
      if ((flags.signedOutLoads ?? 0) >= site.loads) return { signedOut: true };
      if ((flags.homeLoads ?? 0) >= site.loads) return { home: true };
      if (coming.length > 0 && (wait -= 1) <= 0) site.draft.unshift(...coming.splice(0, flags.arrivePerLoad ?? coming.length));
      const size = flags.pageSize ?? 100;
      // Right after Proceed 123RF is busy with the new files: the tab says nothing, or only their number.
      if (site.terms > 0 && site.slowed < (flags.slowLoads ?? 0)) { site.slowed += 1; return { files: [], draft: flags.slowShows === "number" ? site.draft.length : "", pending: site.pending, of: 1 }; }
      return { files: site.draft.slice((n - 1) * size, n * size), draft: site.draft.length, pending: site.pending, of: Math.max(1, Math.ceil(site.draft.length / size)) };
    },
    /** The queue page looks how far the server is. */
    take() {
      if (site.working.length > 0 && (looks += 1) > flags.inWork.looks) ({ list: site.listed, refuse: site.refused, draft: site.draft })[flags.inWork.then].push(...site.working.splice(0));
      for (const file of site.ftp.splice(0, flags.takeAtOnce ?? site.ftp.length)) {
        if (isSlow(file) && flags.inWork.before) site.working.push(file);
        else ((flags.refusedOnFtp ?? []).includes(file.name) ? site.refused : site.listed).push(file);
      }
      const bad = [...site.working.map((f) => ({ name: f.name, why: flags.inWork.words ?? "Vector is in process queue now." })), ...site.refused.map((f) => ({ name: f.name, why: "The vector is damaged." }))];
      const done = site.ftp.length === 0 && flags.queueStatus === undefined && (site.listed.length + bad.length > 0 || flags.nothing === "completed");
      return { status: flags.queueStatus ?? (done ? words.completed : "0%"), done, names: site.listed.map((f) => f.name), refused: bad };
    },
    refresh() { site.notes.push("Refresh FTP"); site.ftp.push(...(flags.afterRefresh ?? []).splice(0)); },
    proceed() {
      site.terms += 1;
      const taken = site.listed.splice(0).slice(flags.lost ?? 0), first = (file) => isSlow(file) && looks === 0;
      site.working.push(...taken.filter(first));
      coming = taken.filter((file) => !first(file));
      wait = flags.arriveLoads ?? 1;
    },
    submit(ids) {
      const gone = site.draft.filter((f) => ids.includes(f.id) && f.complete && !(flags.refuse ?? []).includes(f.id));
      site.submits.push(ids);
      site.draft = site.draft.filter((f) => !gone.includes(f));
      site.pending += gone.length;
      return { notice: "Your photo has been submitted for approval." };
    },
  };
  return site;
}
