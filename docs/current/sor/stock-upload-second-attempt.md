# Upload — ↻ Second attempt: files 123RF calls "Upload unsuccessful" (2026-12-30)

[Upload owner](stock-upload.md) · [123RF submit](stock-upload-123rf-web.md) · [Upload history](stock-upload-history.md) · [factory](stock-upload-factory.md) · handles: [selectors](../selectors/stock-upload-123rf-web.md#second-attempt) · [router](../README.md)

User: "check the files in ftp process page and it says it unsuccessful for some files, it marks [them] as files for second attempt to
upload next time and do not include them to the uploaded files."

## Contract

- **When.** At the end of a real ✔ 123RF submit, by hand or from [Auto upload](stock-upload-auto.md), for every file that 123RF's
  list then shows under "Upload unsuccessful": it still works on it (`queue`) or does not take it (`refused`). A test run marks
  nothing: it does not wait for slow files. A file that is only late, or not in the list at all, is not marked.
- **What the mark does**, for the whole icon (an EPS and its JPG are one): its files leave the uploaded ones of their run
  (`secondTry` beside `files`, so every count follows), the row loses the badge 123RF, the saved status of the stock is "failed"
  with 123RF's words.
- **A file of an earlier upload** that is still listed (`leftover`) is marked too if nobody ever told of it. One that was marked and has
  gone there again since is left alone: the list may only name its first copy.
- **Next time.** Without the badge the icon is "not on this stock yet": a factory, Auto upload and **Limit** take it before the
  others. Only once: a file that was unsuccessful twice goes with the rest, or a broken one would stand first for ever.
- **The mark ends** when the icon is uploaded to 123RF again, when it came after all, or when the user puts the badge 123RF on
  the row by hand. Nothing is asked.
- **Came after all.** 123RF may finish a file by itself later, and Draft shows no names. So the next submit counts: when exactly as
  many more files were there as marked ones are no longer in its list, these are uploaded files again, with their badge
  (`cameLater`). When the numbers do not fit, nothing is changed.
- **Not twice.** Uploading a marked file while 123RF still works on the first one can put it there twice. The result window says to
  press ✔ 123RF submit once more before the next upload; Auto upload does so by itself, every 30 minutes, 4 times at most.
- **Where it is seen**: a yellow `↻ Second attempt · 123RF` in the list and the small preview, **⚠ Problems only** and "Problems
  first", the result window, the log, the run in Upload history (files on top), a factory's line.
- A name that was not uploaded from here is told, not marked.

## Owners

`lib/stockupload/secondtry.ts` (pure: aside, back, who waits, what is left from before), `stockupload/secondtrymarks.ts` (history, badge and status together;
`firstFor`, `secondTryOf`), `SecondTryBadge.tsx`; called from `adoberun.ts` at the end of a run. The robot tells `unsuccessful`
per file (`rf123web/folder.mjs`, `flow.mjs`). Draws: `factorydraw.ts` (`first`), `uploadlimit.ts`. Saved in the
[upload history](STORAGE.md#stock-upload), each file with `why` and `at`.

## Known limits

- Tried on stand-ins and on a copy of a real database, **not yet on 123RF's own page**.
- Whether 123RF replaces an unfinished file when the same name comes again, or keeps both, is not known.

## Tests

`stockupload_second_try`, `stockupload_second_try_ui`, `rf123web_slow_vectors`, `stockupload_rf123_ui`, `stockupload_auto`,
`stockupload_factory`, `stockupload_limit`, `problems_first`.
