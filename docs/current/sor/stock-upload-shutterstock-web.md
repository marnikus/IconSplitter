# Upload — ✔ Shutterstock submit: tab Not submitted to review (2026-12-23)

[Upload owner](stock-upload.md) · [files over FTPS](stock-upload-shutterstock.md) · twin: [Adobe submit](stock-upload-adobe-web.md) · handles: [selectors](../selectors/stock-upload-shutterstock-web.md) · [helper](bridge-helper.md) · [router](../README.md)

User: "let try the factory upload first, then will create a submission part and then
automation." This page is the submission part; automation is not built. It works the page in
one of two ways, chosen in the window and kept: by the page's code, or by [vision](#vision).

FTPS puts files into Shutterstock's tab **Not submitted**. They wait there as "Needs
attention": on the user's page Shutterstock had read neither title nor keywords from our EPS
(they are in the file as XMP only). On a later screenshot of theirs both were there and only the
category was missing. So the run types in what is missing from the app's list, then submits.

## The run

| Step | What is done | Proof before the next step |
|---|---|---|
| browser, sign-in | as for Adobe: visible window, one Chrome profile for every stock, **the user signs in by hand** (30 min) | tab Not submitted is shown, page language English |
| fill in | each file that needs attention, alone: title (its field "Description"), keywords up to 50, category, Illustration, Commercial, Save | the form names exactly this file; values read back from it; "Needs attention" is gone, if need be after a fresh load |
| choose | all complete files of the page | exactly these are ticked; Submit is on and says their number |
| Submit | pressed once per page | — |
| question | a pop-up the robot does not know: **the user answers it** (30 min) | pop-up is gone |
| check | the tab is opened again and counted | files are gone from Not submitted |

Then from the first page again, until nothing in the tab can go.

## Contract

- **The window is the confirmation** ([RULE 20](../rules/DOCS_AND_SAFETY.md#rule-20)): nothing
  is opened or sent before ▶ Start. The password is never asked for, stored or typed; the
  FTPS sign-in is not used.
- **Only what is missing is filled in.** A description of five words, seven keywords (ours
  are added below that), a category or a setting that is there stays as it is.
- **Only files the open list knows are touched**: by name, without the number of Random
  batches, with accepted metadata. A name two icons share with different texts is left out.
  Every other file stays, named with the reason. No filter on how an icon was made: the user
  picks the folder (user, 2026-12-23).
- The text is the title; with the description behind it when the stock's "title +
  description" is on, or the title has under five words. Cut at 1024 letters, between words.
- **Test run** (checkbox, never remembered): the first page is really filled in and saved;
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
(`flow`, `fill`, `send`, `look`); only the page behind them is another one (`sight`).

- **Seeing**: pictures of the robot's own window, in tiles at double size; the texts by the
  recognizer that is part of Windows 10/11 (English), the colours from the pixels. On this
  computer, in memory only: nothing is sent or kept. Beside the picture the browser is asked
  for the address and the size of the page. **No picture is taken of the sign-in page.**
- **Doing**: a mouse and a keyboard of that window. The user's own stay free; other windows
  may cover it; minimized it has no picture, so it is opened again.
- **The full name comes from a click on the picture** (user: "to see full name … click on the
  image first"): a card shows it cut. Look-alike letters (O 0, l 1) and lost signs are allowed
  for, nothing else: `cone_03` is not `cone_01`. A name it does not know is looked at twice.
- **Every file must be recognized** before anything is done, else a missed one would count as
  sent; the run then stops and says "recognized 4 of 5".
- Submit only while exactly the wanted files show the blue frame. Nothing within a thumb of
  "Delete" is ever pressed.
- The page is made as high as it is, so nothing is scrolled; it goes back to the window's
  size when the user must answer.
- About 15 seconds a file; about 22 with a hundred files on the page.

## Who does what

- `tools/bridge/shutterweb/`: `flow` (rounds) → `fill` (one file) / `send` (one page) →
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

- **Never run on Shutterstock itself yet.** Built from one page the user pasted (two files,
  2026-12-23). Guessed until the first test run: how the keyword field splits a list (three
  ways are handled), how fast a card turns complete, and all that follows Submit.
- Vision is measured on three screenshots of the user (a list, two forms) and run on a page
  that looks like them. Guessed: the look of the form for several files, of an open list and
  of a pop-up; that Ctrl and a click adds a file (else its tick box is used).
- Images only, not videos. Category 2, releases and Mature content are left alone.
- Terms: sections 1–16 of the Contributor Terms and the Submission Guidelines, read on
  2026-12-23, do not mention automated tools. Sections 17–18 and the website's own terms
  could not be read. The risk is the account's; the user decides.

## Tests

`shutterweb_steps` (each press, on the pasted page), `_flow` (every step and stop, on a
stand-in), `_run` (one run, request, profile), `_e2e` (real helper and headless browser);
vision: `shutterweb_seen` (recognition), `_sight` (clicks and refusals), `_sight_e2e` (Chrome and
Windows' recognizer on `lookalike.mjs`), `webdriver_sight` (tiles, pixels, mouse, reader);
`stockupload_shutter_files` (texts), `stockupload_shutter_ui` (window, bar, warning, result, reload).
