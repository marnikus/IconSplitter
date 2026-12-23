// tally.mjs — what a run on a stock's website has done so far, and the live line of it.
// The flow only calls it; the run (runs.mjs) shows the snapshots. `own` = the counters
// only this stock has (Adobe: titles shortened, Shutterstock: files filled in).

export function createTally(report = () => undefined, own = { shortened: 0 }) {
  const state = { phase: "opening", round: 0, page: 1, total: null, onPage: 0, submitted: 0, ready: 0, ...own, name: "", tried: null };
  const stuck = new Map();
  const refused = new Set();
  const steps = new Set();
  let inNew = null;
  let unsure = 0;
  let submits = 0;
  const tell = () => report({ ...state, stuck: stuck.size });
  const set = (patch) => { Object.assign(state, patch); tell(); };
  return {
    set,
    /** A step whose proof was read on the page, not one that was merely begun. */
    done: (step) => { steps.add(step); },
    /** Files not submitted yet at the last fresh load; null = the site did not say. */
    inNew: (n) => { inNew = n; },
    phase: (phase) => { if (state.phase !== phase) set({ phase, name: "" }); },
    phaseNow: () => state.phase,
    now: (name) => set({ name }),
    shortened: (file) => { state.shortened += 1; set({ name: file.name }); },
    filled: (file) => { state.filled += 1; set({ name: file.name }); },
    /** The first reason wins, except that a name learned later is added. */
    stuck(file) {
      const old = stuck.get(file.id);
      stuck.set(file.id, old === undefined ? file : { ...old, name: old.name || file.name });
      tell();
    },
    /** Sent once and still there: never sent a second time. */
    refused(file) { refused.add(file.id); this.stuck(file); },
    isRefused: (id) => refused.has(id),
    /** The last Submit was pressed for `n` files; until they are counted, nobody knows where they are. */
    handed: (n) => { unsure = n; submits += 1; },
    isStuck: (id) => id !== null && stuck.has(id),
    /** The left files nobody has a name for yet: the user knows names, not the site's numbers. */
    nameless: () => [...stuck.values()].filter((file) => file.name === "" && file.id !== "").map((file) => file.id),
    freed: (id) => { if (stuck.delete(id)) tell(); },
    submitted: (n) => { unsure = 0; set({ submitted: state.submitted + n, name: "" }); },
    result: () => ({
      submitted: state.submitted, ...Object.fromEntries(Object.keys(own).map((key) => [key, state[key]])), submits, tried: state.tried, unsure, stuck: [...stuck.values()],
      steps: [...steps], inNew: unsure > 0 ? null : inNew,
    }),
  };
}
