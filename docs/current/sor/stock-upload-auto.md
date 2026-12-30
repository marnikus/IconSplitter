# Upload — ⏱ Auto upload: keeps enough files in review at Adobe Stock, Shutterstock and 123RF (2026-12-23)

[Upload owner](stock-upload.md) · [factory](stock-upload-factory.md) · [Adobe submit](stock-upload-adobe-web.md) · [Shutterstock submit](stock-upload-shutterstock-web.md) · [123RF submit](stock-upload-123rf-web.md) · **[Creative Market](stock-upload-creative-auto.md)** (no review: uploads every X hours) · handles: [selectors](../selectors/stock-upload-auto.md) · [router](../README.md)

User: "connect automatically to Adobe Stock every x h and check the tab In review. If
it is below x files (below 50) run the factory (Adobe v1) x times … after 1h check the
tab New and confirm the recent upload … then keep checking … popup setting, clock runs … Full automation."

User, 2026-12-24: "make automatic upload part for Shutterstock same as for Adobe. Make
checkboxes for each stock on top of this dialog …" 2026-12-26: "add also auto upload for 123RF."

## The circle (each stock has its own)

| Step (`AutoStep`) | What is done | Then |
|---|---|---|
| `check` | reads how many files are in review (Adobe: **In review**, Shutterstock and 123RF: **Pending**) and not submitted yet (**New**, **Not submitted**, **Draft**) | fewer than N in review → `upload`; else again in X hours |
| `upload`, `uploading` | the stock's chosen factory, its lines repeated as often as asked, as ONE plan | W hours later `arrive`; 123RF: `submit` |
| `arrive` | are the uploaded files in **New** / **Not submitted**? | all there → `submit`; else again in 10 min; no more came since → `submit` with a warning |
| `submit` | the whole submit run of that stock | `check` in X hours; files 123RF still works on: `submit` again in 30 min, 4 times at most |

**123RF has no `arrive`** (`takesIn`): what goes there over FTP is often in no tab until its submit run takes it in, and that run waits
for the files itself. So W is a quarter of an hour there at first. An upload of which nothing came to Draft is a failure, else its FTP
folder would be filled again and again; a few icons that did not come are a warning.

## Contract

- **One window, a checkbox per stock on top** = on or off; a click on a stock shows its own
  settings. Nothing changes before Save (▶ Turn on), and nothing is ticked beforehand. A stock
  whose settings stay the same keeps its clock.
- **One step at a time for all stocks together** (one robot, one upload): of those that are
  due, the one that waits longest.
- **Shutterstock and 123RF belong to one folder** each, the one open when it is turned on, or the one chosen
  in the window. The user keeps the icons for it in a folder of their own, and their texts are
  typed in from there; 123RF takes hand-made vectors only. With another folder open it does nothing and its line says which one it
  waits for. Adobe Stock takes whatever is listed.
- **No question about AI for Shutterstock**, no filter and no reminder: what goes there is the
  user's choice of folder and factory (user, 2026-12-23 and 24).
- **Turning it on is the confirmation** ([RULE 20](../rules/DOCS_AND_SAFETY.md#rule-20)) for
  every upload and submit that follows: the window shows the rules, what one upload would
  add now, the stock's answers, and the statements of Adobe or of 123RF's "Proceed". The answers are the ones of the stock's
  submit window (Shutterstock: category, page code or vision). Nothing is asked of a stock
  that is off.
- **Only at its times**, if the user sets them (2026-12-24: "uploading only if it is 21:00 Monday –
  Thursday 23:59"; `autotimes.ts`, per stock): one stretch from day and time to day and time, or, by
  choice, only between the two times on each of those days. This computer's clock; the last minute
  counts. Outside them `check` and `upload` wait (nothing is even looked at) and "Do it now" is off;
  what was uploaded is still looked for and submitted. A number in review older than an hour is
  read again before an upload.
- **Never on a guess**: a tab size that was not read is no number; nothing is uploaded, it
  looks again in 10 minutes. By vision a number counts only when two sizes of the picture
  give the same.
- **Never two uploads without a submit between them.** A submit that failed is tried again
  after X hours, and nothing is added before.
- **Never twice after a reload**: `uploading` is stored before the first file goes. A page
  closed meanwhile does not repeat the upload; what arrived is submitted. Overdue steps
  wait one minute after a reload, so there is time to turn it off.
- **A run at work when the page is loaded again stays its own** (`takeFoundRun`): its end is noted, the step
  is not done again (live, 2026-12-30: a submit that had sent all began again and again).
- **While a stock is on, its line is pinned on top of the app, on every tab** (user, 2026-12-23), above
  the bars of runs; Settings opens over the tab that is shown. With none on, one line stands in
  the Upload tab. Turned off by itself, it stays on top with the reason until ✕.
- **One window works**: of several open app windows the one that holds the browser lock
  `iconSplitter.autoUpload` and, of several browsers, the helper's lease ([state database](state-database.md));
  all show the same clock and can turn it off.
- **A few lost files hold nothing back** (user, 2026-12-23): files that could not be uploaded, or
  that the stock never took in, are a warning in the line; the rest is submitted. Only when none
  has arrived after 6 looks does the upload count as failed.
- **It calls the user** when a stock wants a sign-in or asks something: see
  [Adobe submit](stock-upload-adobe-web.md). Nobody there for 30 minutes = one failure, tried
  again after X hours.
- **It gives way** to an upload, a scan or a run of the user, and leaves an open
  window of the user open.
- **It turns itself off** after 3 uploads or submits that failed in a row (a refused sign-in
  must not be tried all night; files that never arrive must not use up the icons), and when
  the user presses Cancel in a bar. The first it says with the warning sound. Adobe's limit is
  no failure: it waits.
- Turning off starts nothing more; a run at work ends by itself or by its own Cancel.
- No result window opens by itself; the line says what happened last, the log keeps all of it.

## Who does what

- `automodel.ts` (settings, state, what comes next; pure) · `autodraft.ts` (what is typed, and
  what Save makes of it; pure) · `autostore.ts` (one record per stock, other windows) · `autodriver.ts` (does one step) · `autoplan.ts` (the plan and the
  forecast) · `autotimes.ts` (when it may upload) · `useAutoUpload.ts` (every second, the lock) · `autowords.ts` ·
  `StockAutoStrip` (the lines) · `StockAutoDialog` (the window) · `StockAutoSettings` (one stock's part).
- `ui/Workbench.tsx` mounts the Upload tab at the start while it is on, whatever tab is shown.
- Helper: `POST /adobe-web/counts` → `adobeweb/counts.mjs` opens both tabs; `POST
  /shutter-web/counts` `{vision}` → `shutterweb/counts.mjs` reads both numbers from the page Not
  submitted; `POST /rf123-web/counts` → `rf123web/counts.mjs`, both from Manage Content, believed once they stay the same for
  6 s (the page shows 0 first). They press nothing and are runs like the others (`job: "counts"`, `"shutter-counts"`, `"rf123-counts"`),
  one at a time; `adoberun.ts` runs them quietly.

## Known limits

- The app page, the helper and the computer must stay on. A page in the background is slowed
  by Chrome to about one tick a minute: steps come up to a minute late.
- Windows may refuse to put a window in front of the one being typed in; the sound and the
  warning come all the same, and its button tries again. The sound needs one click in the
  page after a reload (the browser's rule) and is off with the app's sounds.
- When Chrome asks again for the folder after a restart, uploads fail until the user allows it.
- Proven live: Shutterstock's whole circle (2026-12-24), Adobe's counting and submit, 123RF's upload and submit (2026-12-30).
- 123RF shows the last 30 days on that page; whether its number of Pending leaves older files out is not known.
- A folder is known by its name: two folders of the same name are one.
- The terms note of [Adobe submit](stock-upload-adobe-web.md#known-limits) weighs more here.

## Tests

`adobeweb_counts`, `shutterweb_counts`, `rf123web_counts`, `rf123web_e2e`, `adobeweb_e2e`, `shutterweb_e2e`, `shutterweb_sight_e2e` (the
look, also in a real browser), `stockupload_auto` (what follows what, storage, words), `stockupload_auto_times`, `stockupload_auto_lease`,
`stockupload_auto_draft` (typed settings, Save), `stockupload_auto_found_run`, `stockupload_auto_ui` (window, lines, all circles,
one at a time, folder, failures, reload), `stockupload_auto_pinned` (on top, every tab), `stockupload_factory_run` (its end), `workbench_lazy_svg_tab` (mounted at the start).
