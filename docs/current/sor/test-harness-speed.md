# Test harness — speed on a developer machine (2026-12-01)

Follows [TEST_HARNESS.md](../TEST_HARNESS.md). Measured on the user's Windows
machine (12 cores, 128 GiB, Node 26); numbers are single runs on a machine in
use, so they vary by several seconds.

## What was slow, and what changed

| Finding | Change | Effect |
|---|---|---|
| One file (`bridge_getty_web`) took 70 s of a 106 s run: its "no browser on this machine" tests set `GETTY_WEB_BROWSER` to a missing path, but the helper fell through to the installed Chrome, started the REAL browser and waited for the 30 s time-out, twice | `tools/bridge/webdriver/browser.mjs` `findBrowser`: a set override that does not exist is "not found" — an explicit choice is never replaced | the file 70 s → 10 s; 5 Windows failures gone; no real browser is started by the tests |
| At most 4 workers on any machine (tuned on 2 vCPUs) | `tools/test-harness-policy.ts` `mainWorkerBudget`: more than 6 CPUs → up to 6 workers, two cores left free; ≤ 6 CPUs unchanged | 87 s → 69–85 s. 8 workers were tried: 61–101 s and timing tests began to fail, so 6 |
| `npm run test:affected` did nothing on Windows (`npx` is a `.cmd`; `spawnSync` cannot start it without a shell) | `tools/affected-tests.mjs` runs vitest's own entry with this Node | the scoped retest works on Windows |
| The scoped retest compares with `origin/main`: on a long branch that is most of the suite (361 of 586 files) | `npm run test:changed` = `affected-tests --changed --run`: only what is NOT committed yet (base `HEAD`) | a small edit runs the few files that can observe it |
| `bridge_crash_guard` imported a Windows drive path as a module; `getty_web_session` read POSIX permission bits on Windows | a file URL; the mode check is skipped on win32 | 2 more Windows failures gone |

Full suite here: **106 s → 69–85 s** over four runs (the machine was in use), failures **25 → 17**.

## Everyday use

- While editing: `npm run test:changed` (uncommitted changes only).
- Before a commit: `npm run test:affected` (everything the branch changed),
  or name the files: `npx vitest run tests/<file>`.
- Gates (`npm run verify`) always run the complete suite; scoping never
  replaces them. A change to the harness itself still runs everything.

## Still failing on this Windows machine (17 tests, 5 files)

`upload_flag_viewport` (10), `verify_execution` (4), `docs_navigation` (page
sizes counted with CRLF), `fs_case_collisions`, `getty_web_browser` (one kill
test). They fail the same way with or without any change and are not caused by
load. Under heavy load `svg_builder_perf_compose`, `svg_builder_export_speed`,
`upload_ui` and `harness_coverage` may time out once; each passes alone.

## Not done

Per-file start-up (module transform and collection for 586 files) is the next
largest cost; merging small test files or sharding was not attempted.
