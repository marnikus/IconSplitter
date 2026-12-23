# Upload — ✔ Shutterstock submit: tab Not submitted to review (2026-12-23)

[Upload owner](stock-upload.md) · [files over FTPS](stock-upload-shutterstock.md) · twin: [Adobe submit](stock-upload-adobe-web.md) · handles: [selectors](../selectors/stock-upload-shutterstock-web.md) · [helper](bridge-helper.md) · [router](../README.md)

User: "let try the factory upload first, then will create a submission part and then
automation." This page is the submission part; automation is not built.

FTPS puts files into Shutterstock's tab **Not submitted**. They wait there as "Needs
attention": on the user's page Shutterstock had read neither title nor keywords from our EPS
(they are in the file as XMP only). So the run types them in from the app's list, then submits.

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

## Who does what

- `tools/bridge/shutterweb/`: `flow` (rounds) → `fill` (one file) / `send` (one page) →
  `look` (waits, pop-ups, tab) → `page` → `steps` (inside the page); `run`, `routes`, `browser`.
- `tools/bridge/webdriver/` holds what both stocks share: `runs` (one run at a time, window
  to the front), `runroutes`, `stockwindow` and `tabs` (each stock its own tab), `session`,
  `waits`, `tally`, `pagesteps`.
- App: `shutterstock.ts` (texts and categories), `StockShutterDialog.tsx`,
  `shuttersettings.ts` (the category, kept). Bar, warning, end window and the kept run are
  Adobe's (`adoberun.ts`); the words of each stock are in `runsites.ts`. One robot at a time
  in the app, so [Auto upload](stock-upload-auto.md) waits for this run too.
- `POST /shutter-web/start` `{category, files: [{name, description, keywords}],
  stopBeforeSubmit}`; `progress`, `cancel`, `show`, `close` as `/adobe-web/`.
  `SHUTTER_WEB_BROWSER`, `_CDP`, `_PROFILE`, `_HEADLESS=1`; `_ORIGIN` loopback only (tests).

## Known limits

- **Never run on Shutterstock itself yet.** Built from one page the user pasted (two files,
  2026-12-23). Guessed until the first test run: how the keyword field splits a list (three
  ways are handled), how fast a card turns complete, and all that follows Submit.
- Images only, not videos. Category 2, releases and Mature content are left alone.
- Terms: sections 1–16 of the Contributor Terms and the Submission Guidelines, read on
  2026-12-23, do not mention automated tools. Sections 17–18 and the website's own terms
  could not be read. The risk is the account's; the user decides.

## Tests

`shutterweb_steps` (each press, on the pasted page), `_flow` (every step and stop, on a
stand-in), `_run` (one run, request, profile), `_e2e` (real helper and headless browser);
`stockupload_shutter_files` (texts), `stockupload_shutter_ui` (window, bar, warning, result, reload).
