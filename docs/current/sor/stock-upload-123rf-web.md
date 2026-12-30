# Upload — ✔ 123RF submit: from the FTP folder to review (2026-12-26)

[Upload owner](stock-upload.md) · [files over FTP](stock-upload-123rf.md) · twins: [Adobe submit](stock-upload-adobe-web.md), [Shutterstock submit](stock-upload-shutterstock-web.md) · handles: [selectors](../selectors/stock-upload-123rf-web.md) · [helper](bridge-helper.md) · [router](../README.md)

User: "add automatic submit for 123rf on page. after the content was added vs FTP it more complicated to submit it vs page",
with the six steps below, 123RF's pages and pictures of them.

Files that arrived over FTP come to **Draft** once somebody went through "Upload content" — or by themselves: 123RF may have taken
them in already (user, 2026-12-26: "if … the[y] are already in drafts do not need do step in ftp process").

## The run

| Step | What is done | Proof before the next step |
|---|---|---|
| browser, sign-in | as for the other stocks: visible window, one Chrome profile for every stock, **the user signs in by hand** (30 min) | tab Draft is shown and its files counted |
| what waits already | a real run first selects and submits what is in Draft (user's run of 2026-12-26: 13 ready files stood behind an empty FTP folder) | as below |
| the short way | Draft held as many files as were uploaded from here since the last submit (`due`): the run ends here, FTP is left out | their number, and that they are gone |
| to the queue | Upload content → Vectors → Commercial → Proceed → Upload via FTP | each pop-up or page is there; the licence says Commercial |
| "check if all images were upload" | 123RF's list is read until it is through, and compared with the upload history; while a file is missing, "Refresh FTP" up to 4 times | — (what is missing is named at the end) |
| an empty FTP folder | "Refresh FTP" once, then back to Draft: what is there is sent; while fewer than `due` were seen, Draft is loaded again until none has come for 3 minutes | — (how many are nowhere is told at the end) |
| Proceed | pressed once, with files in the list only | Manage Content is shown |
| "wait in draft" | Draft is loaded again every 20 s until all files taken in are there; when some are and no more came for a minute, **those go now**. None for 3 minutes: 123RF's list is asked again. It ends when none has come for 10 minutes; a tab that does not get ready is "not yet", no failure | the number of Draft |
| "select all on page and submit" | "Select all on this page", then Submit | exactly these are ticked; Submit says their number |
| tutorial | "Guide 1/2 … Skip, Next" over the page: **Skip** is pressed, at any step (user, 2026-12-26: "click … to skip") | — |
| question | a pop-up the robot does not know: **the user answers it** (30 min) | pop-up is gone |
| check | Draft is opened again and counted | files are gone from Draft |

Then from the first page again, until nothing in Draft can go.

## Contract

- **English and Czech, both** (user, 2026-12-26: "can be also in cz language"; one visit can mix them). Every step goes by 123RF's own
  ids and by numbers, never by a word, but one: the state of the queue. "Completed", "Dokončeno" and 100 % mean through, less than
  100 % means working. With any other word it is through once all files 123RF counts have stood in its list for 25 s.
- **The tutorial** is known by its mark `data-action="skip"`, not by a word; one without that button is left alone. Every other pop-up is
  the user's to answer.
- **"Upload unsuccessful" is not always a refusal** (user, 2026-12-30, with a picture: "Vector is in process queue now."): 123RF has it and
  still works on it (`inWork` reads its words; the Czech ones are a guess). It holds nothing back: ready files go first, then the list is asked
  again: in Draft → sent; ready in the list → Proceed once more; refused → named with 123RF's own words. Not ready in time: named, and kept in
  the note (`left`) for the next submit; Auto upload comes back by itself. A refused one is looked for once more (`maybe`): its words may be unknown.
- **The user may press Proceed in the window themselves**: the run sees Manage Content and goes on from there.
- **The window is the confirmation** ([RULE 20](../rules/DOCS_AND_SAFETY.md#rule-20)). It shows what "Proceed" agrees to in the
  user's name: 123RF's statements word for word, the link to its agreement, and its rule for vectors. Nothing is opened before
  ▶ Start. The password is never asked for, stored or typed; the FTP sign-in is not used.
- **No folder has to be open**, and every file waiting in Draft is meant, also an older one.
- **An empty FTP folder is no error**: nothing is agreed to, and what is in Draft is sent. So the real run after a test run works.
- **By number, for Draft shows no names** (`due`): icons uploaded from here (an EPS and its JPG are one) after the upload the last
  submit knew, and what it left. The note about that (`rf123mark.ts`) moves at the end of every real run; a cancelled or
  failed one keeps what it did not send. As many sent as uploaded = "All N files … are submitted".
- **Rather too many than too few**: `due` too high costs a look into the FTP folder, too low would leave files in it. So without a
  note (first run) FTP is looked into, and files that were nowhere last time (`maybe`) must be in Draft on top of `due`.
- **What was missing** (`missingOf`): the history does not say what 123RF took in before. The oldest upload with a
  file in the list is the start; every icon sent since then must be in it. Without any match nobody can tell, and nothing is said.
  Files that came to Draft by themselves are not missing: names are told only when the numbers say that so many are.
- **Test run** (never remembered): everything but Submit. 123RF really takes the files in; they stay in Draft.
- **No load while 123RF still answers**: 20 s of rest after Proceed; after Submit the run waits for a new message, a
  smaller number or files that left. A load before that could cut the request off.
- **A press that did nothing is made once more.** Every press refuses on another page than its own.
- **It stops** when the page is not as expected: a queue with files that stands still for 10 minutes (its own words are
  shown), a pop-up that does not open, a dead Submit.
- **Honest count**: sent means gone after a fresh load. A file that stayed is not sent twice in one run; the reason is
  that its data is not complete (no green tick), or that 123RF left it. Draft shows no file names, so it goes by 123RF's number.
- **Never pressed**: Delete, AI auto-fill, Upload CSV, Save draft. Nothing in a file is changed.
- The log has counts only. The names of the uploads of the last 14 days go to the helper on this computer, no further.

## Owners

Helper `tools/bridge/rf123web/`: `steps` (inside the page), `page`, `look` (Draft, ticking), `folder` (from FTP to 123RF's list), `arrive` (to Draft, in parts), `send`,
`flow`, `counts` (Pending and Draft, for [Auto upload](stock-upload-auto.md), which starts this run by itself), `run`, `browser`, `routes` (`/rf123-web/…`); shared parts in `webdriver/`, since this run also `looking`. App:
`rf123submit.ts`, `rf123want.ts` (what is sent, 123RF's words), `rf123mark.ts` (how far the last submit got), `StockRf123Dialog.tsx`, `StockRf123Terms.tsx`, `runsites.ts` (`RF123_SITE`); run, bar, warning and end
window are those of [Adobe submit](stock-upload-adobe-web.md). One robot at a time.

## Known limits

- Built on the pages the user pasted. **First live run, 2026-12-26**: 14 files taken in; it stood still at "Dokončeno", then gave up on
  a Draft that did not get ready within a minute while 123RF was "Processing 1 of 1 Photos". Second run: its tutorial stopped it twice, then the
  user cancelled at an empty queue. Third run, 15:23: **14 taken in, 14 submitted, 0 left**, in about a minute.
  Not seen, so guessed: an empty FTP folder, files that come to Draft by themselves, files 123RF refuses in its queue, a second page of Draft (its number field and Enter),
  123RF under an address per language (`cz.123rf.com`).
- Files the user submits by hand on 123RF stay in `due` until the next run: that one waits its 3 minutes once and tells that they were nowhere.
- **2026-12-30, live**: 12 taken in, two not in Draft after 10 minutes, so nothing was sent; the next run called them refused. Repaired
  the same day; whether such a vector comes to Draft by itself or wants a second Proceed was not seen: both are built.
- On 2026-12-26, by hand, 14 of 15 files went; one with a green tick stayed in Draft, without a word from 123RF.

- A real run that stops while it selects the first files marks "Upload content …" as the failed step; its reason is right.

## Tests

`rf123web_steps` (the pasted pages), `rf123web_flow` (a stand-in made of them), `rf123web_slow_vectors`, `rf123web_run`, `rf123web_e2e` (helper and a real
Chrome), `stockupload_rf123_ui`.
