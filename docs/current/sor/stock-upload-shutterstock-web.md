# Upload — ✔ Shutterstock submit: tab Not submitted to review (2026-12-23)

[Upload owner](stock-upload.md) · [files over FTPS](stock-upload-shutterstock.md) · twin: [Adobe submit](stock-upload-adobe-web.md) · handles: [selectors](../selectors/stock-upload-shutterstock-web.md) · [helper](bridge-helper.md) · [router](../README.md)

The submission part after the factory's upload; [Auto upload](stock-upload-auto.md) starts it by itself. It works
the page in one of two ways, chosen in the window and kept: by the page's code, or by [vision](#vision).

User, 2026-12-23: "only select all them than select the category objects than press submit."
That is the run. User, 2026-12-24: "use select page to select all … not one by one slowly".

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

- **Files are ticked with the page's own "Select page"** (`look.tickPage`): one file is ticked,
  the dark bar shows, the button is pressed; which file is which does not matter.
  What is not meant is unticked then. One by one only for a few files, or without the button.
- **A file keeps its id for the run** (`page.createIds`): a new upload goes by its name until its
  picture, and with it its number, comes.
- **Many files are saved, and leave the tab, in parts**: the run waits while more of them do, and
  saves the rest again when a load cut the saving short.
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
- The text is the title, with the description behind it when the stock's "title + description" is
  on or the title has under five words; cut at 1024 letters, between words.
- **Test run** (checkbox, never remembered): the first page really gets its category, saved;
  Submit is read, not pressed.
- **It stops** when the page is not as expected: three files in a row that could not be
  filled in before any could, a category the page does not offer (it names those it does),
  another page language, a dead Submit.
- **After Submit nothing was asked** in the first real run; what is asked is kept (`asked`) and
  shown in the end window.
- **Honest count**: sent means gone after a fresh load. A file that came back is not sent
  twice in one run. Nothing is deleted.

## Vision

User, 2026-12-23: "add option … using only vision and mouse clicking. Do same steps". The rounds,
checks and stops above are the same; only the page behind them differs (`sight`).

- **Seeing**: pictures of the robot's own window; the texts by the recognizer that is part of
  Windows 10/11 (English), the colours from the pixels. In memory only: nothing is sent
  or kept. The browser is asked for the address and the page's size. **No picture of the sign-in page.**
- **Doing**: a mouse and a keyboard of that window. The user's own stay free; other windows
  may cover it; minimized it has no picture, so it is opened again.
- Without "Select page": the first file and Shift on the last, then one by one with Ctrl or the tick box.
- **A file is known by its place** in an unchanged list (`cards.byPlace`): its picture comes after its
  name, and of a name sometimes only ".eps" is read, then once more (user's run, 2026-12-24).
- **The full name comes from a click on the picture** (user: "to see full name … click on the
  image first"), only when a file needs texts: a card shows it cut. Look-alike letters (O 0, l 1) and lost signs
  are allowed, nothing else: `cone_03` is not `cone_01`. An unknown name is looked at twice.
- **Every file must be recognized** first, else a missed one would count as sent; the run then
  stops and says "recognized 4 of 5".
- Submit only while exactly the wanted files show the blue frame. Nothing above the tabs but
  "Select page", and nothing near "Delete", is ever pressed.
- **The window stays a normal page** (user, 2026-12-24: "it zoom in a lot and no other
  controls here?"): never enlarged, only made as large as the screen when it is small.
  Only for a list or form that does not fit, it is laid out higher until the run ends or asks.
- A file's places are measured from its coloured label: orange "Needs attention",
  green "Ready to submit".
- What is not found is looked for in the next of three sizes. After a blind minute the run stops.
- On the test page: 95 files in 67 seconds (by code 11). So many need a window with
  five columns, as the user's; 1,800 points are too narrow.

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
  `StockShutterAnswers.tsx` and `shuttersettings.ts` (category and way, kept). Bar, warning, end window and the kept run are
  Adobe's (`adoberun.ts`); the words of each stock are in `runsites.ts`. One robot at a time in the app.
- `POST /shutter-web/start` `{category, files: [{name, description, keywords}],
  stopBeforeSubmit, vision}`; `counts` `{vision}` (numbers of the tabs, `counts.mjs`); `progress`, `cancel`, `show`, `close` as `/adobe-web/`.
  `SHUTTER_WEB_BROWSER`, `_CDP`, `_PROFILE`, `_HEADLESS=1`; `_ORIGIN` loopback only (tests).

## Known limits

- **Live: one real submit, 4 of 4 files** (user, 2026-12-24). Built from one page the user pasted
  (2026-12-23). Still guessed: how the keyword field splits a list, and a question after Submit.
- Vision is measured on the user's screenshots (lists, forms, the bar) and run on a page that
  looks like them. Guessed: the look of an open list and of a pop-up; what Shift and Ctrl do.
- Images only. Category 2, releases and Mature content are left alone.
- Terms: sections 1–16 of the Contributor Terms and the Submission Guidelines (2026-12-23) do
  not mention automated tools; 17–18 and the website's terms could not be read. The user decides.

## Tests

`shutterweb_steps` (each press, on the pasted page), `_flow` (every step and stop, on a
stand-in), `_run` (one run, request, profile), `_counts`, `_e2e` (real helper and headless browser);
vision: `shutterweb_seen` (recognition), `_sight` (clicks), `_sight_e2e` (on `lookalike.mjs`),
`webdriver_sight` (tiles, pixels, mouse, reader);
try such a change in a **visible** window too: a hidden one never flickers;
`stockupload_shutter_files` (texts), `stockupload_shutter_ui` (window, bar, warning, result, reload).
