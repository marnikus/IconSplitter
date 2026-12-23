// waits.mjs — the deadlines of the Adobe run; how a run waits and stops is shared
// with the other stocks (../webdriver/waits.mjs).

import { PERSON_MS } from "../webdriver/waits.mjs";

export { checkCancel, sleep, StopRun, until, untilCalm } from "../webdriver/waits.mjs";

export const DEFAULTS = Object.freeze({
  pollMs: 400, calmReads: 3, loginMs: PERSON_MS, humanMs: PERSON_MS, loadMs: 60_000, busyMs: 90_000,
  fieldMs: 60_000, tileMs: 15_000, saveMs: 240_000, dialogMs: 240_000, againMs: 5_000, sendMs: 240_000, lagMs: 4_000, lagTries: 4, reopenMs: 8_000,
  maxRounds: 500, reasonMs: 20_000, reasonPollMs: 150,
});
