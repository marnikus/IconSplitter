# Export file names and Windows' path limit

Parent: [SVG to upload export](upload-export.md) · [upload file naming](upload-rename.md) · [SVG builder export names](svg-builder-register-refresh.md)

Owner: `src/lib/upload/stemfit.ts` (the fit, the temporary name, the refusal text).
Callers: `src/upload/exportplan.ts` (`planFor`, `fitForCommit`), `src/upload/exportcommit.ts`
(`commitFile`), `src/upload/renameexport.ts`, `src/svgBuilder/actions/sheetexport.ts`
(`resolveExportStem`), `src/svgBuilder/sheetwriter.ts` (`writePackageFile`). Tests: `tests/upload_export_longpath.test.ts`,
`tests/upload_export_longpath_ui.test.tsx`, `tests/export_stem_fit.test.ts`; the fake
folder at the limit is `tests/helpers/tightdir.ts`.

## Why (2026-12-08, user)

"The folder and file exist… after export it says Failed: A requested file or
directory could not be found at the time an operation was processed." The row's
`export` folder path was 143 characters and its upload file name 155. Measured on
the user's disk: 4,049 exported files, none past 259 characters; 260 empty
`export` folders; 15 EMPTY `*.tmp` files at 254–259 characters.

- Windows allows 259 characters for a whole path — for the browser also with
  `LongPathsEnabled` set.
- The browser writes `<name>` through a temporary `<name>.crswap` twin, 7
  characters longer. A name that can be created but not written stays EMPTY.
- A page cannot see how long a folder's path is. Only the disk can answer.

Two faults. (1) The FIRST export of a row used the upload file name unfitted —
only the rename of an existing package fitted it. (2) The commit wrote through
`<name>.tmp`, so it needed `<stem>.svg.tmp.crswap` (15 past the stem) while the
fit probed `<stem>.jpeg.crswap` (12): a fitted name could not be exported again.

## The rule

- A stem fits a folder when `<stem>.jpeg.crswap` can be created there
  (`fitStemToDir`; the probe is removed again). No writer makes a longer name.
- A stem that does not fit loses whole words from its end until it does
  (`shrinkUploadNameToBudget`); then the working name, shortened the same way;
  then the last resort (`sheet`; `icon` for SVG to upload).
- **SVG to upload** asks the disk even about a short working name
  (`probeWorkName`): a pair folder sits at any depth. An existing `export` folder
  is asked at preflight; a FIRST export is fitted by `fitForCommit`, when the
  commit makes the folder — a run that commits nothing still creates nothing.
- **SVG builder** fits an upload file name; its own `<sheet>_v<N>` working name
  is written as it is — no disk call, by the export speed contract
  (`tests/svg_builder_export_speed.test.tsx`: no probe, no remove). A sheet whose
  folder cannot hold that name is refused WITH the reason (below); an upload
  file name (✎ File name) is then fitted.
- **Rename** of an exported package: the same fit, unchanged.

## The commit's temporary file

`tmpNameOf(name)` = `_<8 hex of sha256(name)>.tmp`: its own per final file (svg /
jpg / eps commit side by side), the same on every run, 13 characters whatever the
stem. The protocol is unchanged: tmp → read back → verify → write the file → read
back and compare → remove the tmp. Committed or refused, the temporary file goes;
a refused write that left a NEW output empty removes that too (a file with
content is the previous package and stays). An older `<name>.tmp` is left alone.

## What the user sees

- The package commits under the shortened name. `export.json` `uploadName` and
  the name store (`iconSplitter.upload.names.v1`) take it, so
  `upload-export-name-<id>` shows what is on disk.
- `upload-note-<id>`: "File name shortened to fit the folder's path (Windows
  allows 260 characters): `<name>`" (`nameShortenedNote`).
- The batch line: "· N file name(s) shortened to fit the folder path"
  (`ExportRunResult.shortenedFrom` carries the name that was asked for).
- A write that is still refused is explained by `writeRefusal` (both tabs),
  which asks the disk instead of repeating the browser:
  - the name's twin cannot be made but a short name can → "“`<file>`” cannot be
    written here: its path would pass Windows' 260-character limit. Use a shorter
    upload file name or move the folder higher."
  - not even a short name can be made → "the export folder cannot be written: it
    was moved or removed, or its own path is at Windows' 260-character limit (…)"
  - the name fits → the write's own message (a file open elsewhere, a full disk).
