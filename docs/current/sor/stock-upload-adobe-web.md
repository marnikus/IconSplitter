# Upload — ✔ Adobe submit: tab New to review, by itself (2026-12-22)

[Upload owner](stock-upload.md) · handles: [selectors](../selectors/stock-upload-adobe-web.md) · [helper](bridge-helper.md) · [router](../README.md)

User: "open the browser same as the Getty Images does and log it to the Adobe
Stock website, and automatically approve all files in tab New … category Graphic
resources … Recognizable people or property No … remove some title words if more
than 200 char … select all (100 max) … confirm next two pop ups."

SFTP puts files into Adobe's tab **New**; they are reviewed only after a person
answers and submits them on the website. This run does that part.

## The run

| Step | What is done | Proof before the next step |
|---|---|---|
| browser | own visible Chrome/Edge window, own profile | page is on Adobe's own address |
| sign-in | **the user signs in by hand**; the profile remembers it | tab New is shown |
| answers | Select All · category · people/property **No** · AI box | read back from the page |
| titles | each red file alone: a title over 200 loses whole words from its end | file turned green |
| save | Save work | no unsaved files |
| Submit | at most one page = 100 files | terms pop-up is open |
| terms | both boxes, one after the other, Continue | next pop-up is open |
| human check | **waits for the user**, never answered by the app | pop-up is gone |
| last pop-up | Select all, Submit | exactly the expected number is ticked, 1–100 |
| check | page is opened again and counted | files are gone from New |

Rounds repeat until New holds no file that can go.

## Contract

- **The window is the confirmation** ([RULE 20](../rules/DOCS_AND_SAFETY.md#rule-20)):
  it lists the steps, the answers and Adobe's own statements, which the run agrees
  to in the user's name. Nothing is opened or sent before ▶ Start.
- **The AI question has no default.** Adobe asks for a declaration only the user
  can make. Yes ticks, No unticks, Mixed leaves each file's box as it is. Kept
  afterwards; the category too (default Graphic Resources, 10432).
- **Trial** does every step but the last Submit. The answers *are* saved on Adobe.
  Never remembered, so a later run is not a trial by accident.
- **The password is never asked for, stored or typed.** The SFTP sign-in is a
  different one and is not used. While another site is shown (Adobe's sign-in),
  the run only looks; it presses and reloads nothing.
- **It stops** at Adobe's warning about AI content without the box ticked, when
  the account may not submit, and when a step does not show its proof in time.
- **Files that stay red are left on Adobe**, named with the reason (fewer than 5
  keywords, no title, refused by Adobe). Nothing is deleted. A file Adobe refused
  once is not sent again in the same run.
- **Honest count**: submitted means gone from New after a fresh load. Files handed
  over right before Cancel or a crash are told apart, with the hint "In review".

## Who does what

- `tools/bridge/adobeweb/`: `run` (one run at a time) → `flow` (rounds) →
  `prepare` (answers, titles, save) / `submit` (pop-ups) → `page` (CDP) → `steps`,
  `dialogsteps` (inside the page). `titles` shortens; `tally` counts; `waits`
  holds the deadlines; `browser` is the window; `routes` the HTTP side.
- The run lives **in the helper**, so a page reload does not stop it. The app
  (`adoberun.ts`) asks every second and keeps the run's name, so after a reload
  the bar comes back **when the Upload tab is opened**. A run that had ended shows
  its result again, or nothing once the helper forgot it: never as a failure. The
  helper does not restart itself while a run works.
- Bar: `StockAdobeProgress.tsx`, words in `adobewords.ts`, Cancel stops before the
  next press, the result stays until ✕, other tabs keep it on top. What the user
  must do (sign in, human check) and why it stopped stand in full in its note. The log gets counts only, no file names.

## Helper routes

- `POST /adobe-web/start` `{category, ai: yes|no|keep, stopBeforeSubmit}` →
  `{ok, runId}`; 400 for a missing answer; 409 with the working run's `runId`.
- `GET /adobe-web/progress?runId=` → `{run: {runId, state, progress, result} | null}`.
- `POST /adobe-web/cancel` `{runId}` · `POST /adobe-web/close`.
- Profile `~/.iconsplitter/adobe-stock-profile` (`--adobe-profile`,
  `ADOBE_WEB_PROFILE`); `ADOBE_WEB_BROWSER`, `ADOBE_WEB_CDP`, `ADOBE_WEB_HEADLESS=1`.
  `ADOBE_WEB_ORIGIN` takes a loopback address only (tests).

## Known limits

- Built from the page as the user saved it on 2026-12-22 and from Adobe's own page
  code. **Never run against the live site** (no live calls in development): use
  Trial for the first run, and again when Adobe changes its page.
- Adobe's General Terms (6.6, as summarised in research, not read word for word)
  allow access only through the interface Adobe provides or authorizes. The risk is
  the contributor account's; the user decides whether to use this.

## Tests

`adobeweb_titles` (shortening), `_steps` (each press, on the saved page), `_flow`
(every step and every stop, on a stand-in of Adobe's page), `_run` (one run, look,
cancel), `_e2e` (real helper and headless browser on a local stand-in);
`stockupload_adobe_ui` (window, bar, reload, lost helper).
