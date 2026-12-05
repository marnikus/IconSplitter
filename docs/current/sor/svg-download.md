# Generate SVG: Download selected

[Generate SVG](svg-generation.md) · [selectors](../selectors/svg-generation-list.md#bulk-bar-svg-bulk)

Owner: `src/lib/svgdownload.ts` (pure: which files, which names),
`src/svg/download/` — `downloadrows.ts` (a row's files, the session's last
choice), `rundownload.ts` (the run, Cancel, "inside the opened folder"),
`downloadprogress.ts` + `SvgDownloadProgress.tsx` (the bar),
`SvgDownloadButton.tsx`, `SvgDownloadDialog.tsx`, `useDownloadButton.tsx`;
`src/ui/pickroot.ts` `pickTargetFolder`. Tests: `tests/svg_download_plan.test.ts`,
`tests/svg_download_run.test.ts`, `tests/svg_download_ui.test.tsx`.

Added 2026-12-05 (user): download all selected rows into a folder from the
pinned bulk bar; a popup chooses the file types (SVG, AI source image) and the
folder, whose path is shown after the folder button.

## The button

`svg-download` — "⬇ Download (N)" in the pinned bar beside Get data; off while
no row is checked, and while a download runs (one at a time: a second would
share the bar and its Cancel). Pressed, it reads the checked rows once and
opens the popup.

## What a row gives

- **SVG** — the version the row SHOWS (`previewTargetOf`: the user's choice,
  else the newest), the same file as the preview, Copy and Get data. A row with
  no SVG yet gives none and is counted ("N rows have no SVG yet").
- **AI source image** — the chosen image (`mainImageOf`: the preferred image
  version, else the original AI output).
- The files are copied byte for byte, flat into the folder, under their own
  names. Nothing in the opened folder changes.

## The popup (`svg-download-dialog`)

- Two checkboxes, both ticked at first: `svg-download-kind-svg`,
  `svg-download-kind-ai`, each with how many files it gives.
- `svg-download-folder` "📁 Folder…" opens the folder picker (Chrome / Edge;
  elsewhere `svg-download-folder-note` says so). `svg-download-path` shows the
  folder's FULL path, captured like a scan root's (the clipboard copy, a folder
  the app already placed, then the local helper — it appears when found); until
  then the folder's name and "full path not found yet: copy the folder's path
  in Explorer and press Ctrl+V here" — a pasted path that names THIS folder is
  bound and shown (`captureFromPaste`). Never a guess (I-63).
  The pick never takes the tab's queued root or ＋ Add folder.
- `svg-download-inside` warns when the folder is the opened folder or inside it:
  the next scan or Register would find the copies.
- `svg-download-summary`: how many files will be saved, the rows with no SVG,
  or "Tick SVG or AI source image." `svg-download-go` stays off until a folder
  is picked and there is a file to save; `svg-download-cancel` / `-close`, Esc
  and a click outside close the popup.
- While it is open every key is the popup's (window capture), so the list's
  E / Q / A / D … cannot act behind it.
- The ticked types and the folder are remembered for the session (memory only).

## Saving

- Download closes the popup and saves through the tab's bar
  (`svg-download-progress-*`, the shared lifecycle): Cancel stops before the
  next file and keeps what was saved; the summary stays until its ✕ —
  "N files saved to `<path>` · N could not be read or written · N rows have no
  SVG yet".
- No overwrite (RULE 23): a name already in the folder, or taken earlier in
  the same download (two folders' `fog_AI.svg`), is kept; the copy gets the
  next free " (2)", " (3)" … name, compared case-blind as on Windows.
- A combined root is read like one folder.
