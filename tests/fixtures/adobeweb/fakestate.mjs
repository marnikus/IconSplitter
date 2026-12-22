// fakestate.mjs — what the stand-in Adobe site remembers between page loads:
// the files of tab "New", what was submitted, and the switches of a test.

export const PAGE = 100;

/** One file as an upload leaves it: metadata from the file, nothing else answered. */
export function fakeFile(n, patch = {}) {
  return {
    id: String(7000000000 + n), name: `${String(n).padStart(4, "0")}-icon_01_v1.eps`, title: `Simple line icon number ${n}`,
    keywords: 12, category: null, releases: null, ai: false, included: true, ...patch,
  };
}

export const fakeFiles = (count, patch = () => ({})) => Array.from({ length: count }, (_, i) => fakeFile(i + 1, patch(i + 1)));

export function createFakeState(files, flags = {}) {
  const state = {
    files: files.map((f) => ({ ...f })), flags: { ...flags }, submits: [], loads: 0,
    load(page) {
      state.loads += 1;
      if (state.flags.signedOutLoads > 0) { state.flags.signedOutLoads -= 1; return { signedOut: true }; }
      // What Adobe's server writes into every fresh page: the total, and whether this account may submit.
      const context = state.flags.noContext === true ? {} : { total: state.files.length, user: state.account() };
      return { files: state.files.slice((page - 1) * PAGE, page * PAGE), ...context };
    },
    /** `limit` = how many files this account may still submit; `payout: false` = no payout information. */
    account() {
      if (state.flags.payout === false) return { canSubmitAssetsToModeration: false, submissionEligibilityDisabledReason: "PAYMENT_PROVIDER_NOT_CONFIGURED" };
      if (state.flags.limit !== undefined && state.flags.limit <= 0) return { canSubmitAssetsToModeration: false, submissionEligibilityDisabledReason: "SUBMISSION_LIMIT_REACHED" };
      return { canSubmitAssetsToModeration: true, submissionEligibilityDisabledReason: null };
    },
    /** Keeps the edits; the ids it could not keep come back. */
    save(edits) {
      const failed = [];
      for (const edit of edits) {
        const file = state.files.find((f) => f.id === edit.id);
        if (file === undefined || file.failSave === true) { failed.push(edit.id); continue; }
        Object.assign(file, { ...edit, failSave: file.failSave });
      }
      return failed;
    },
    submit(ids) {
      const allowed = state.flags.limit ?? Infinity;
      const good = ids.filter((id) => state.files.find((f) => f.id === id)?.refuse !== true).slice(0, allowed);
      const errorIds = ids.filter((id) => !good.includes(id));
      if (state.flags.limit !== undefined) state.flags.limit -= good.length;
      const successIds = ids.filter((id) => !errorIds.includes(id));
      state.submits.push(successIds.map((id) => ({ ...state.files.find((f) => f.id === id) })));
      state.files = state.files.filter((f) => !successIds.includes(f.id));
      return { errorIds, successIds };
    },
  };
  return state;
}
