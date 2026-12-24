# Upload — ✔ Shutterstock submit: tab Not submitted to review (2026-12-23)

[Upload owner](stock-upload.md) · [files over FTPS](stock-upload-shutterstock.md) · twin: [Adobe submit](stock-upload-adobe-web.md) · handles: [selectors](../selectors/stock-upload-shutterstock-web.md) · [helper](bridge-helper.md) · [router](../README.md)

User: "let try the factory upload first, then will create a submission part and then
automation." This page is the submission part; automation is not built. It works the page in
one of two ways, chosen in the window and kept: by the page's code, or by [vision](#vision).

User, 2026-12-23, once the uploads worked: "now only is need open my profile and then on page …
only select all them than select the category objects than press submit." That is the run.

FTPS puts files into Shutterstock's tab **Not submitted**. They wait there as "Needs
attention": their title and keywords are read from the file, the category is missing.

## The run

| Step | What is done | Proof before the next step |
|---|---|---|
| browser, sign-in | as for Adobe: visible window, one Chrome profile for every stock, **the user signs in by hand** (30 min) | tab Not submitted is shown, page language English |
| all files | every file of the page that needs attention is ticked; the category is chosen once for all; Save once | exactly these are ticked; the form shows the category; "Needs attention" is gone, if need be after a fresh load |
| texts | only a file that still needs attention, alone: title (its field "Description"), keywords up to 50, from the list open in the app; Save | the form names exactly this file; values read back from it; "Needs attention" is gone |
| choose | all complete files of the page | exactly these are ticked; Submit is on and says their number |
| Submit | pressed once per page | — |
| question | a pop-up the robot does not know: **the user answers it** (30 min) | pop-up is gone |
| check | the tab is opened again and counted | files are gone from Not submitted |

Then from the first page again, until nothing in the tab can go.

## Contract

- **The window is the confirmation** ([RULE 20](../rules/DOCS_AND_SAFETY.md#rule-20)): nothing
  is opened or sent before ▶ Start. The password is never asked for, stored or typed; the
  FTPS sign-in is not used.
- **No folder has to be open**, and every file waiting in the tab is meant, wherever it came
  from (user: "select all them"). No filter on how an icon was made: the user picks what they
  upload.
- **Only what is missing is filled in.** A file that is complete is sent as it is, with its own
  category. A description of five words, or seven keywords, stays (ours are added below that).
- **Texts come only from an open list**, by file name, without the number of Random batches,
  with accepted metadata. A name two icons share with different texts gives none. A file that
  stays incomplete is left in the tab and named with what to do.
- The text is the title; with the description behind it when the stock's "title +
  description" is on, or the title has under five words. Cut at 1024 letters, between words.
- **Test run** (checkbox, never remembered): the first page really gets its category, saved;
  Submit is read, not pressed.
- **It stops** when the page is not as expected: three files in a row that could not be
  filled in before any could, a category the page does not offer (it names those it does),
  another page language, a dead Submit.
- **What comes after Submit is not known.** Its words and buttons are kept in the result
  (`asked`) and shown in the end window, so a later version can answer it.
- **Honest count**: sent means gone after a fresh load. A file that came back is not sent
  twice in one run. Nothing is deleted.

## Vision

User, 2026-12-23: "add option … using only vision and mouse clicking. Do same steps but by
recognition process of opened web page." The rounds, checks and stops above are the same
(`flow`, `bulk`, `fill`, `send`, `look`); only the page behind them is another one (`sight`).

- **Seeing**: pictures of the robot's own window; the texts by the recognizer that is part of
  Windows 10/11 (English), the colours from the pixels. In memory only: nothing is sent
  or kept. The browser is asked for the address and the size of the page. **No picture is taken of the sign-in page.**
- **Doing**: a mouse and a keyboard of that window. The user's own stay free; other windows
  may cover it; minimized it has no picture, so it is opened again.
- All files are chosen with a click on the first and Shift on the last, as the page's own tip
  says; what that misses, one by one with Ctrl, else by the tick box.
- **The full name comes from a click on the picture** (user: "to see full name … click on the
  image first"), only when a file needs texts: a card shows it cut. Look-alike letters (O 0, l 1) and lost signs
  are allowed, nothing else: `cone_03` is not `cone_01`. An unknown name is looked at twice.
- **Every file must be recognized** before anything is done, else a missed one would count as
  sent; the run then stops and says "recognized 4 of 5".
- Submit only while exactly the wanted files show the blue frame. Nothing above the
  tabs, where "Delete" stands, or near that word is ever pressed.
- **The window stays a normal page** (user, 2026-12-24: "it zoom in a lot and no other
  controls here?"): never enlarged, only made as large as the screen when it is small.
  Only for a list or form that does not fit, the page is laid out higher until the run ends or
  asks; it is always higher than its window (the footer), so its height is not followed.
- A picture is always the whole view: for a part of it a visible window zooms each time.
- A file's places are measured from its label: orange "Needs attention", green "Ready to submit".
- What is not found is looked for in the next of three sizes; labels may be a letter or two
  off, names may not. After a blind minute the run stops and says why.
- On the test page: 4 files in 17 seconds, 100 in 58; one that needs texts 15 more.

## Who does what

- `tools/bridge/shutterweb/`: `flow` (rounds) → `bulk` (category for all) / `fill` (one file) / `send` (one page) →
  `look` (waits, pop-ups, tab) → `page` → `steps` (inside the page); `run`, `routes`, `browser`.
  Vision: `sight` (the page as `flow` wants it) → `seen` (picture → files, form, pop-up),
  `cards` (the same file in the next picture), `names`.
- Vision in `webdriver/`: `eyes` (tiles), `ocr` + `ocr.ps1` (Windows' recognizer, one process a
  run), `png` (colours), `hands` (mouse, keys), `stage` (size of the page).
- `tools/bridge/webdriver/` holds what both stocks share: `runs` (one run at a time, window
  to the front), `runroutes`, `stockwindow` and `tabs` (each stock its own tab), `session`,
  `waits`, `tally`, `pagesteps`.
- App: `shutterstock.ts` (texts and categories), `StockShutterDialog.tsx`,
  `shuttersettings.ts` (category and way, kept). Bar, warning, end window and the kept run are
  Adobe's (`adoberun.ts`); the words of each stock are in `runsites.ts`. One robot at a time
  in the app, so [Auto upload](stock-upload-auto.md) waits for this run too.
- `POST /shutter-web/start` `{category, files: [{name, description, keywords}],
  stopBeforeSubmit, vision}`; `progress`, `cancel`, `show`, `close` as `/adobe-web/`.
  `SHUTTER_WEB_BROWSER`, `_CDP`, `_PROFILE`, `_HEADLESS=1`; `_ORIGIN` loopback only (tests).

## Known limits

- **Nothing was ever submitted on Shutterstock itself.** Two vision runs saw the real tab;
  the second found all 4 files but not its own ticks (the green label was unknown). Built from one page the user pasted (two files,
  2026-12-23). Guessed until the first test run: that Save on several files keeps a category
  for all, how the keyword field splits a list, and all that follows Submit.
- Vision is measured on three screenshots of the user (a list, two forms) and run on a page
  that looks like them. Guessed: the look of the form for several files (its
  words are from the pasted page), of an open list and of a pop-up; what Shift and Ctrl do.
- Images only, not videos. Category 2, releases and Mature content are left alone.
- Terms: sections 1–16 of the Contributor Terms and the Submission Guidelines, read on
  2026-12-23, do not mention automated tools. Sections 17–18 and the website's own terms
  could not be read. The user decides.

## Tests

`shutterweb_steps` (each press, on the pasted page), `_flow` (every step and stop, on a
stand-in), `_run` (one run, request, profile), `_e2e` (real helper and headless browser);
vision: `shutterweb_seen` (recognition), `_sight` (clicks and refusals), `_sight_e2e` (Chrome and
Windows' recognizer on `lookalike.mjs`), `webdriver_sight` (tiles, pixels, mouse, reader);
try such a change in a **visible** window too: a hidden one never flickers;
`stockupload_shutter_files` (texts), `stockupload_shutter_ui` (window, bar, warning, result, reload).
