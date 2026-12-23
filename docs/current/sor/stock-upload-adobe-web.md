# Upload — ✔ Adobe submit: tab New to review, by itself (2026-12-22)

[Upload owner](stock-upload.md) · [why declined](stock-upload-adobe-declined.md) · [by itself](stock-upload-auto.md) · handles: [selectors](../selectors/stock-upload-adobe-web.md) · [helper](bridge-helper.md) · [router](../README.md)

User: "open the browser same as the Getty Images does and log it to the Adobe
Stock website, and automatically approve all files in tab New … category Graphic
resources … Recognizable people or property No … remove some title words if more
than 200 char … select all (100 max) … confirm next two pop ups."

SFTP puts files into Adobe's tab **New**; they are reviewed only after a person
answers and submits them on the website. This run does that part.

## The run

| Step | What is done | Proof before the next step |
|---|---|---|
| browser | visible Chrome/Edge window, Getty's profile when it has one | page is on Adobe's own address |
| sign-in | **the user signs in by hand** (waits 30 min); the profile remembers it | tab New is shown |
| answers | Select All · category · people/property **No** · AI box | read back from the page |
| titles | each red file alone: a title over 200 loses whole words from its end | file turned green |
| save | Save work | no unsaved files |
| Submit | at most one page = 100 files | terms pop-up is open |
| terms | both boxes, one after the other, Continue | next pop-up is open |
| human check | **waits for the user** (30 min), never answered by the app | pop-up is gone |
| last pop-up | Select all, Submit | exactly the expected number is ticked, 1–100 |
| check | page is opened again and counted | files are gone from New |

Rounds repeat until New holds no file that can go, or Adobe takes no more.

User, later the same day: "do not send the final submit form on last popup but
confirm in program that all steps were able to finish … say user in popup how many
files were able to send for review, how many stay in tab New and why".

## Contract

- **The window is the confirmation** ([RULE 20](../rules/DOCS_AND_SAFETY.md#rule-20)):
  it lists the steps, the answers and Adobe's own statements, which the run agrees
  to in the user's name. Nothing is opened or sent before ▶ Start.
- **"Created with AI" is one checkbox for all files**, off at first, kept afterwards
  like the category (default Graphic Resources, 10432). User, 2026-12-23: "mark
  files as AI only if popup submit has this feature on … if user need to mark some
  file as AI he will do it manually". On (`ai: "yes"`) ticks Adobe's box for all
  files. Off (`"keep"`) never touches it: new files have it off, and a box the user
  ticked on Adobe stays — so does one an earlier run ticked. No mark per file here:
  that was built once and taken out again at the user's word.
- **Test run** (checkbox) does every step on one page (≤100 files) but the last
  Submit, and reads that this button is on with exactly the right files ticked. The
  answers *are* saved on Adobe. Never remembered, so a later run is no test by
  accident. It passes only when at least one file got that far.
- **A step is "worked" when its proof was read on the page** (`steps` of the
  result), never because it was begun. The window marks the step a stop belongs to.
- **The password is never asked for, stored or typed.** The SFTP sign-in is a
  different one and is not used. While another site is shown (Adobe's sign-in),
  the run only looks; it presses and reloads nothing.
- **It stops** at Adobe's warning about AI content without the box ticked, and
  when a step does not show its proof in time.
- **Limit**: every fresh page carries Adobe's own answer whether this account may
  submit (`SUBMISSION_LIMIT_REACHED`, `PAYMENT_PROVIDER_NOT_CONFIGURED`). It is read
  before each round, so nothing more is prepared or sent. Files a limit turned back
  are not called faulty. Submit off without a reason is never called a limit.
- **Files that stay red are left on Adobe**, named with the reason (fewer than 5
  keywords, no title, refused by Adobe). Nothing is deleted. A file Adobe refused
  once is not sent again in the same run.
- **Honest count**: submitted means gone from New after a fresh load; "stayed" is
  Adobe's own total of New at the last load (pages the run never opened included),
  else "not known". Files handed over right before Cancel or a crash are told
  apart, with the hint "In review".
- **Result window** (`StockAdobeResult`, words in `adoberesult.ts`): opens by itself
  once at every end, over any tab: sent, stayed, the reasons with counts and names,
  and the steps after a test run or a stop before anything went. The bar's
  "Review results" opens it again.
- **One tab**: tabs that Chrome brings back in the robot's window are closed at the
  start, or the user may sign in on one the robot does not look at. In a window that
  stayed open the run goes on in its own tab and touches no other (`tabs.mjs`).

## Who does what

- `tools/bridge/adobeweb/`: `run` (one run at a time) → `flow` (rounds) →
  `prepare` (answers, titles, save) / `submit` (pop-ups) → `page` (CDP) → `steps`,
  `dialogsteps` (inside the page). `titles` shortens; `tally` counts; `waits`
  holds the deadlines; `browser` is the window; `routes` the HTTP side. What
  [Shutterstock](stock-upload-shutterstock-web.md) needs too is in `webdriver/`.
- The run lives **in the helper**, so a page reload does not stop it. The app
  (`adoberun.ts`) asks every second and keeps the run's name, so after a reload
  the bar comes back **when the Upload tab is opened**. A run that had ended shows
  its result again, or nothing once the helper forgot it: never as a failure. The
  helper does not restart itself while a run works, nor for a minute after it.
- Bar: `StockAdobeProgress.tsx`, words in `adobewords.ts` and `runsites.ts`, Cancel stops before the
  next press, the result stays until ✕, other tabs keep it on top. What the user
  must do (sign in, human check) and why it stopped stand in full in its note. The log gets counts only, no file names.
- **When Adobe needs the user** (2026-12-23): the helper brings its window to the front
  (`webdriver/stockwindow.mjs`), the progress carries `waitUntil`, and `StockAdobeAttention.tsx` warns over any
  tab: what to do, the time left, a sound of its own every 30 s until answered or closed. If the
  user presses the last Submit too, tab New is counted and the files are sent ones.

## Helper routes

- `POST /adobe-web/start` `{category, ai: yes|no|keep, stopBeforeSubmit}` →
  `{ok, runId}`; 400 for a missing answer; 409 with the working run's `runId`.
- `GET /adobe-web/progress?runId=` → `{run: {runId, state, progress, result} | null}`.
- `POST /adobe-web/cancel` `{runId}` · `POST /adobe-web/close`.
- Profile: `--adobe-profile` (`ADOBE_WEB_PROFILE`), else Getty's `--getty-profile`
  while `--getty-headed` is on, so **one Chrome remembers every stock's sign-in**
  (user, 2026-12-22), else `~/.iconsplitter/adobe-stock-profile`. Both may run at
  once: each drives its own tab and closes none that is driven.
- **`stock_login.bat`** (`tools/bridge/stocklogin.mjs`): a site may refuse a sign-in
  in a window that a program can drive, so the user signs in to every stock in a
  normal Chrome on the same profile, closes it, then starts the app's run. It first
  switches that profile to "Continue where you left off" (no website is reachable
  meanwhile): without it, closing with X drops browser-lifetime logins (measured).
  A window opened by hand is never killed; the run says to close it.
- `ADOBE_WEB_BROWSER`, `ADOBE_WEB_CDP`, `ADOBE_WEB_HEADLESS=1`.
  `ADOBE_WEB_ORIGIN` takes a loopback address only (tests).

## Known limits

- Built from the page as the user saved it on 2026-12-22 and from Adobe's own page
  code; so is the limit. **Proven live: one test run** (the
  user's, 2026-12-22 23:56, 7 of 7 files ready, nothing sent). Not yet: the last
  Submit and the limit. Use the test run again when Adobe changes its page.
- Adobe's General Terms (6.6, as summarised in research, not read word for word)
  allow access only through the interface Adobe provides or authorizes. The risk is
  the contributor account's; the user decides whether to use this.

## Tests

`adobeweb_titles` (shortening), `_steps` (each press, on the saved page), `_flow`
(every step and every stop, on a stand-in of Adobe's page), `_run` (one run, look,
cancel), `_attention` (30 minutes, window to the front, finished by hand), `_e2e` (real helper and headless browser on a local stand-in);
`stockupload_adobe_ui` (window, bar, reload, lost helper), `stockupload_attention_ui` (the warning), `stockupload_adobe_result`
(counts, reasons, steps, the result window), `stock_login` (the normal sign-in window).
