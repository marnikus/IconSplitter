// tally.mjs — what an Adobe run has done so far, and the live line of it. The
// flow only calls it; the run (run.mjs) shows the snapshots.

export function createTally(report = () => undefined) {
  const state = { phase: "opening", round: 0, page: 1, total: null, onPage: 0, submitted: 0, ready: 0, shortened: 0, name: "", tried: null };
  const stuck = new Map();
  const refused = new Set();
  const steps = new Set();
  let hands = null;
  let inNew = null;
  let unsure = 0;
  let submits = 0;
  const tell = () => report({ ...state, stuck: stuck.size });
  const set = (patch) => { Object.assign(state, patch); tell(); };
  return {
    set,
    /** A step whose proof was read on the page, not one that was merely begun. */
    done: (step) => { steps.add(step); },
    /** Files whose AI box is off because they were made by hand; an empty list still says "looked for". */
    hands(files) { hands = new Map([...(hands ?? []), ...files.map((f) => [f.id, { id: f.id, name: f.name }])]); },
    hasHands: () => hands !== null && hands.size > 0,
    /** Files in tab New at the last fresh load; null = Adobe did not say. */
    inNew: (n) => { inNew = n; },
    phase: (phase) => { if (state.phase !== phase) set({ phase, name: "" }); },
    now: (name) => set({ name }),
    shortened: (file) => { state.shortened += 1; set({ name: file.name }); },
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
    /** The left files nobody has a name for yet: the user knows names, not Adobe's numbers. */
    nameless: () => [...stuck.values()].filter((file) => file.name === "" && file.id !== "").map((file) => file.id),
    freed: (id) => { if (stuck.delete(id)) tell(); },
    submitted: (n) => { unsure = 0; set({ submitted: state.submitted + n, name: "" }); },
    result: () => ({
      submitted: state.submitted, shortened: state.shortened, submits, tried: state.tried, unsure, stuck: [...stuck.values()],
      steps: [...steps], inNew: unsure > 0 ? null : inNew,
      byHand: hands === null ? null : [...hands.values()],
    }),
  };
}
