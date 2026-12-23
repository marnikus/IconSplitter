# Upload — ⏱ Auto upload: keeps enough files in review at Adobe Stock (2026-12-23)

[Upload owner](stock-upload.md) · [factory](stock-upload-factory.md) · [Adobe submit](stock-upload-adobe-web.md) · handles: [selectors](../selectors/stock-upload-auto.md) · [router](../README.md)

User: "connect automatically to Adobe Stock every x h and check the tab In review. If
it is below x files (below 50) run the factory (Adobe v1) x times … after 1h check the
tab New and confirm the recent upload … do Adobe submit of all images in New … then
keep checking … popup setting, clock runs … information what number of files will be
added soon, turn on of the feature in upload section. Full automation."

## The circle

| Step (`AutoStep`) | What is done | Then |
|---|---|---|
| `check` | reads the size of **In review** and **New** | fewer than N in review → `upload`; else again in X hours |
| `upload`, `uploading` | the chosen factory, its lines repeated as often as asked, as ONE plan | W hours later `arrive` |
| `arrive` | are the uploaded files in **New**? | all there → `submit`; else again in 10 min; no more came since → `submit` with a warning |
| `submit` | the whole [Adobe submit](stock-upload-adobe-web.md) run | `check` in X hours |

## Contract

- **Turning it on is the confirmation** ([RULE 20](../rules/DOCS_AND_SAFETY.md#rule-20)) for
  every upload and submit that follows: the window shows the rules, what one upload would
  add now, the answers and Adobe's statements. Category and "Created with AI" are the ones
  of Adobe submit. Nothing is asked of Adobe while it is off.
- **Never on a guess**: a tab size that was not read is no number; nothing is uploaded, it
  looks again in 10 minutes.
- **Never two uploads without a submit between them.** A submit that failed is tried again
  after X hours, and nothing is added before.
- **Never twice after a reload**: `uploading` is stored before the first file goes. A page
  closed meanwhile does not repeat the upload; what arrived is submitted. Overdue steps
  wait one minute after a reload, so there is time to turn it off.
- **While it is on, its line is pinned on top of the app, on every tab** (user, 2026-12-23), above
  the bars of runs; Settings opens over the tab that is shown. Off, the line stands in the Upload
  tab. Turned off by itself, it stays on top with the reason until ✕.
- **One window works**: of several open app windows the one that holds the browser lock
  `iconSplitter.autoUpload`; all show the same clock and can turn it off.
- **A few lost files hold nothing back** (user, 2026-12-23): files that could not be uploaded, or
  that Adobe never took in, are a warning in the line; the rest is submitted. Only when none
  is in New after 6 looks does the upload count as failed.
- **It calls the user** when Adobe wants a sign-in or its human check: see
  [Adobe submit](stock-upload-adobe-web.md). Nobody there for 30 minutes = one failure, tried
  again after X hours.
- **It gives way** to an upload, a scan or an Adobe run of the user, and leaves an open
  window of the user open.
- **It turns itself off** after 3 uploads or submits that failed in a row (a refused sign-in
  must not be tried all night; files that never arrive must not use up the icons), and when
  the user presses Cancel in a bar. The first it says with the warning sound. Adobe's limit is
  no failure: it waits.
- Turning off starts nothing more; a run at work ends by itself or by its own Cancel.
- No result window opens by itself; the line says what happened last, the log keeps all of it.

## Who does what

- `automodel.ts` (settings, state, what comes next; pure) · `autostore.ts` (kept in the
  browser, other windows) · `autodriver.ts` (does one step) · `autoplan.ts` (the plan and the
  forecast) · `useAutoUpload.ts` (every second, the lock) · `autowords.ts` ·
  `StockAutoStrip` (the line) · `StockAutoDialog` (the window).
- `ui/Workbench.tsx` mounts the Upload tab at the start while it is on, whatever tab is shown.
- Helper: `POST /adobe-web/counts` → `counts.mjs` opens both tabs and presses nothing. It is a
  run like the others (`job: "counts"`), one at a time; `adoberun.ts` runs it quietly.

## Known limits

- The app page, the helper and the computer must stay on. A page in the background is slowed
  by Chrome to about one tick a minute: steps come up to a minute late.
- Windows may refuse to put a window in front of the one being typed in; the sound and the
  warning come all the same, and its button tries again. The sound needs one click in the
  page after a reload (the browser's rule) and is off with the app's sounds.
- When Chrome asks again for the folder after a restart, uploads fail until the user allows it.
- The whole circle is proven on a local stand-in. Live: the submit and the reading of tab Not
  accepted are; the sizes of In review and New, and a circle of hours, are **not yet**.
- The terms note of [Adobe submit](stock-upload-adobe-web.md#known-limits) weighs more here.

## Tests

`adobeweb_counts`, `adobeweb_e2e` (the look, in a real browser), `stockupload_auto` (what
follows what, storage, words), `stockupload_auto_ui` (window, line, the circle, failures,
reload), `stockupload_auto_pinned` (on top, every tab), `stockupload_factory_run` (its end), `workbench_lazy_svg_tab` (mounted at the start).
