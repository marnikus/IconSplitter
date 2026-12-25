# Performance — how hard the app works, and what it does to the PC (2026-12-25)

Parent: [shared shell](shared.md) · [helper](bridge-helper.md) · handles: [selectors/shared](../selectors/shared.md#performance)

User: *"a popup to see how the system was overloaded … CPU and GPU … a graph over all the time, to understand if some changes make it weaker or
stronger"* · *"I prefer to isolate the app's performance … then the full PC"* · *"make sure no performance issue after adding this feature"*.
Design: Figma file "Film", section "Performance popup" (node `5244:35`).

## What it shows

- **Button** (`perf-button`, top bar, every tab): the app's CPU and GPU now. Red: a part of the PC was over 90 % for a minute and the app took more than
  half of it; yellow: other programs did. Grey: paused, or not measured (the tooltip says why).
- **Three answers**: the app now (light / medium from 30 % / heavy from 60 %, its larger part), stronger or weaker after the chosen update, the PC's week.
- **Rows**, the app alone first: processor, graphics card, graphics memory, memory, page freezes (seconds a minute), answer to a click; then the
  time for 100 icons of three jobs (dots); then the whole PC with the app's part in orange. Orange = app, blue = PC, red = overloaded.
- **Before / After**: averages over the same number of measured minutes right before and right after the update, at most 40 hours each. Under 5 % apart, or
  too little to notice, is "Same". Less is *better* for the app; the PC is only *lower* / *higher*. Under an hour on one side: "Too early to say".
- A time that was not measured is a gap, never zero. From two weeks on one point is one day.

## What counts as "the app"

Its own tab + the helper + everything the helper starts (robot windows, Inkscape, the meter itself). Not the other tabs of Chrome.

- **Its tab**: Windows does not tell which tab a process is. Once per page load, when the page rests (no job, no freeze), a background thread works for 1.2 s in a known
  on/off pattern while the meter watches; the process that follows it is the tab (`tab.mjs`: clearly, and clearly better than any other — never a guess).
  Until it is found the app's numbers are left out (`null`), the PC's are kept. Not found: tried again after 30 s, 1, 2, then every 5 minutes.
  A page that closes or loads again says goodbye (`/perf/left`), so its successor is measured at once.
- **Graphics card**: Chrome has one graphics process for all tabs. Its work is the app's only while the app is in front.
- Disk: only the whole PC; Windows does not count the app's part exactly.
- Graphics numbers need an NVIDIA card; without Windows only the processor and memory of the PC are measured.
- A minute is "used" when somebody clicked or typed in the app within two minutes, or a job ran ("Only while I use the app").
- Jobs count from 10 icons on: *Open a folder* (`svg/scan.ts`), *Register icons* (`svg/registerprogress.ts`), *Approve icons* (`svg/reviewact.ts`).

## What it costs — keep it so

| Part | How | Measured (Ryzen 5 5600X) |
|---|---|---|
| Meter process | one PowerShell running `meter.cs` (direct Windows / NVIDIA calls), asked every 5 s, waits in between, below normal priority | 94 ms of one core a minute, 94 MB |
| Helper's part | one row a minute | 16 ms a minute |
| Page | one short request every 10 s (popup open: 5 s; hidden or no helper: 60 s); the browser's own observers | no difference to the app before it |

WMI or .NET counters take 0.3–2.4 s of work for **one** reading: never use them here. Measuring starts with the first page that reports, not with the helper.
A meter that hangs or dies is started again three times, then left alone. The same day the helper's update check stopped reading all source files every
10 s ([self-update](bridge-autoupdate.md)): a resting helper went from 4.4 s to 0.9 s of processor time a minute.

## Where it is kept

`performance/performance.sqlite` beside `databases.json` (`~/IconSplitter`): `minutes`, `updates` (a new commit the helper runs), `jobs`, `meta` (the pause).
Not in the library database: the numbers belong to the PC, and another library must not lose them. Nothing is thrown away: 62 MB for a year day and night.
No prompts, names of files or keys are in it; the running job is one of a fixed list of names.

## Owners and tests

| Part | File |
|---|---|
| Helper: addresses, readings → minutes, storage, tab, process | `tools/bridge/perf/{routes,monitor,reading,store,tab,source}.mjs`, `meter.cs`, `meter.ps1` |
| Page: what it measures and reports | `src/perf/{pagemeter,pagework,pagewatch,findtab,client}.ts`, started by `src/start.tsx` |
| Numbers and words | `src/perf/{measures,answers,graphscale,when}.ts` |
| Screen | `src/perf/Perf{Button,Dialog,Table,Row,Graph,Point,Axis}.tsx`, `usePerfHistory.ts`, `hoverstore.ts`, `perf.css` |

`--no-perf` starts a helper that measures nothing. Tests: `perf_tab`, `perf_monitor`, `perf_store`, `perf_routes`, `perf_source` (asks the real meter on Windows
and limits its cost), `perf_start`, `perf_page`, `perf_measures`, `perf_hooks`, `perf_ui`, `bridge_update_rest`.
