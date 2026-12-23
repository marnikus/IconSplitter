# Upload — ✕ Adobe declined: why Adobe Stock did not accept images (2026-12-23)

[Upload owner](stock-upload.md) · [Adobe submit](stock-upload-adobe-web.md) · [history](stock-upload-history.md) · handles: [selectors](../selectors/stock-upload-adobe-declined.md) · [router](../README.md)

User: "mark all rejected images by the stock … review of all images in Adobe Stock,
tab Not accepted … match them with images in Upload history (small red icon,
declined label, also specify if it was technical issue or just too similar image or
any other mistake) … small statistic how many was uploaded to Adobe Stock and how
many rejected … user can specify how many images from the past should be controlled".

## Contract

- **It only looks.** The run opens Adobe's tab **Not accepted**, presses one image
  after another and reads the reason. No step here can change, send or delete
  anything on Adobe (`declinedsteps.mjs` has one press: the image itself).
- **How many** is the user's number, 1–10000, 100 at first, kept in this browser.
  It counts from the top of Adobe's tab, page after page (100 a page).
- **The reason is Adobe's number**, read from what Adobe's own component holds, so it
  does not depend on the site's language. It is taken only from the copy that belongs
  to the image shown (file ID on the page). No number: Adobe's own words are kept.
  Short words: `declinereasons.ts` (8 Too similar, 9 Technical: quality, 37 AI mark
  missing …); the tooltip has Adobe's words and the day of the check.
- **Never another image's reason**: a panel counts only when it shows the pressed file.
  No answer in time = "without an answer", no mark; three in a row stop the run.
- **Matching** (`lib/stockupload/declined.ts`): only runs of `adobe-stock`; by file
  name without the `0007-` rank and without case; by the name without its ending only
  when the full name is unknown. A name uploaded more than once: the upload nearest
  to Adobe's date, else the last. Names the history does not know are listed, not guessed.
- **The mark is a part of the history record** (`declined` on the file: Adobe's id,
  number, words, day of the check). A damaged mark is dropped, its run stays. The same
  answer again changes nothing; another reason replaces the old one. Marks are not
  taken back by Undo, like the rest of the history.
- **A stopped or cancelled check keeps what it read** and says that it is not complete.
- **In the list** an image is declined until it goes up to that stock again. Its stock
  badge stays, so the [factory](stock-upload-factory.md) does not send it a second time.
- **The statistic counts this app's history**, not the whole Adobe account: uploaded
  files, declined files found so far, and the reasons, most frequent first.

## Where it shows

- **✕ Adobe declined** (bulk bar) and **✕ Check declined on Adobe** (history, Adobe
  Stock): the window with the numbers, how many to check, Start, and **Select declined
  in the list**.
- The bar at the top while it works; at the end the result window opens by itself.
- `✕ Declined · Too similar` in the history rows and in the Upload list; "N declined" in
  the run's line; one line of numbers for the chosen stock.

## Who does what

- Helper: `POST /adobe-web/declined` `{count}` → `{runId}`; progress and cancel are those
  of [Adobe submit](stock-upload-adobe-web.md#helper-routes), one run of either kind at a
  time (`job` tells which). `declined.mjs` (flow) → `page.mjs` `declined` → `declinedsteps.mjs`;
  `session.mjs` (sign-in, stop words) is shared by both. A helper older than this answers 404.
- App: `adoberun.ts` (both jobs), `declinedmarks.ts` (writes and looks up the marks),
  `declinedwords.ts`, `StockDeclinedDialog`, `StockDeclinedResult`, `DeclinedNumbers`,
  `DeclinedBadge`. The log gets counts only, no file names.

## Known limits

- Built from Adobe's own page code. **Proven live** by the user's run of 2026-12-23: 2045
  images asked for and read (of 2088), none without an answer, newest first.
- Adobe has no list of reasons: each image is opened, so many of them take a while.
- Files that **Remove unsuccessful uploads** took out of the history are not found.
- The terms note of [Adobe submit](stock-upload-adobe-web.md#known-limits) holds here too.

## Tests

`adobeweb_declined` (every step and stop), `adobeweb_e2e` (real helper and headless
browser, two pages), `stockupload_declined` (matching, marks, numbers),
`stockupload_adobe_declined_ui` (window, bar, result, marks, reload, old helper).
