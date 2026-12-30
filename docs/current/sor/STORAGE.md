# Storage map — current keys and files

Jump to a domain; validate everything read from storage (RULE 13). Image-edit keys carry metadata only, never image bytes or prompts.

**Since 2026-12-24 every `iconSplitter.*` store is in the library database, not in the browser**
([state database](state-database.md)): read "localStorage `iconSplitter.…`" below and on the detail
pages as "the store `iconSplitter.…`". IndexedDB keeps only folder permissions, captured paths and secrets.

**Detail pages:** [Generate SVG and image edits](storage/svg.md) · [SVG to upload](storage/upload.md) · [SVG builder](storage/svg-builder.md).

Performance minutes, updates, jobs: `performance/performance.sqlite` beside the helper's `databases.json` ([performance](performance.md)).

## Batch and sheets

| Where | What | Rules |
|---|---|---|
| localStorage `iconSplitter.presets.v1` | preset list (JSON) | validated on read (RULE 13) |
| localStorage `iconSplitter.lastPreset.v1` | last-used preset name | restores on boot |
| IndexedDB `iconSplitter/handles` | source/dest directory handles per preset | permission re-requested on restore |
| IndexedDB `iconSplitter/handles` store `batchPreviews` (DB v4, `PREVIEW_STORE`) | one rendered batch preview per row: key `<rootName>::<relPath>`, value `{ relPath, count, thumbs, boxes, status: "done", rootName, at, key }` — `key` is the `previewKey` the record was rendered under (I-68); the fallback-shaped record an undecodable file produced is what persists | validated entry-by-entry on read (`isStoredPreview`, RULE 13): junk → that row is simply not restored; written on every rendered `done` preview (`at` = write time); "↺ Regenerate splits" overwrites the row, plain Preview reuses it while the key matches the current settings and re-renders stale rows; Clear deletes this root's rows |
| localStorage `iconSplitter.batch.merges.v1` | per-item split decisions per preset: `{"<preset>": {"<relPath lowercase>": 0…0.15 \| null}}` (`lib/batchmerges`, I-67) | validated entry by entry on read (RULE 13): junk value/key → that entry only; capped at 500 rows per preset and 20 presets (oldest preset dropped); written by the ONE `rowMerges` effect in `useBatch`; pruned on scan; a preset's map dies with the preset (Delete) |
| `<refDir>/<base>.json` | per-reference source status records | rewritten after every scan/batch; app-owned, overwrite allowed |
| `<root>/_split_output/…` or custom dest | batch outputs | never overwritten (I-8) |

## Selection

| Where | What | Rules |
|---|---|---|
| `<root>/review-decisions.json` | **legacy** approve/decline records — read as a fallback only | never written or deleted by this build (I-42); a local pair file wins; corrupt → warn + keep memory (I-12) |
| IndexedDB `iconSplitter/handles["__selection__"]` | Selection V2 review root handle (compatible key retained) | permission re-requested on restore |
| localStorage `iconSplitter.selectionV2.prefs.v1` | V2 view prefs `{ mode, thumbHeight }` | validated + clamped on read (RULE 13) |

## Shared paths and log

| Where | What | Rules |
|---|---|---|
| IndexedDB `iconSplitter/rootpaths` | the picked folders' real full paths, records `[{ handle, path, how }]` — one per folder HANDLE (I-63) | normalised + validated on write and read (I-29/I-39); identity is `isSameEntry`, never the name; capped at 20; never leaves the browser. The old name-keyed `localStorage iconSplitter.rootpaths.v1` is **never read** (a guess may not survive as data, I-59) |
| localStorage `iconSplitter.log.v1` | the global activity log: `{ v, max, minimized, entries }` | validated + re-sanitised on read; foreign version or corrupt JSON → the default state (I-25); cap 50–1000 governs display and storage; no key, header, data URL or payload may enter it (I-24) |
| localStorage `iconSplitter.session.v1` | the restart snapshot: last tab, the review view, the sheet options and each list tab's **checked ids** + active id + anchor (`svg`, `upload`, `builder`, `stockUpload`, `batch`, `v2`) | validated field by field on read (`lib/session`, RULE 13); a selection change is written in the same task, everything else after 250 ms; the write is read back and retried once (`state/sessionstore.ts`); a page never overwrites a snapshot another page stamped after its own last selection change (`lib/sessionorder`) |

Original Selection tab removal: stored `tab: "selection"` is read as
`selectionV2`; the existing `selection` session view slice remains V2's filter,
sort, active row and comparison state. Obsolete `collapsed` state is dropped.
No session schema/key, shared root handle or pair-sidecar deletion is performed.

## Stock Upload

| Where | What | Rules |
|---|---|---|
| localStorage `iconSplitter.stockUpload.factories.v1` | [upload factories](stock-upload-factory.md) per stock: name, lines (list filter + count), last edit, and removed ids | one owner: `src/stockupload/factorystore.ts`; validated on read; mirrored in the library database on Folders too |
| localStorage `iconSplitter.stockUpload.adobeSubmit.v1`, `….adobeRun.v1` | [Adobe submit](stock-upload-adobe-web.md): last category and "Created with AI" (damaged = off); the shown run `{runId, ended, auto, job}`, so a reload finds it (damaged = none) | `src/stockupload/adobesettings.ts`, `adoberun.ts`; removed with the bar's ✕ (run) |
| localStorage `iconSplitter.stockUpload.shutterSubmit.v1` | [Shutterstock submit](stock-upload-shutterstock-web.md): last category (damaged = Objects) and `vision` (missing = no) | `src/stockupload/shuttersettings.ts` |
| localStorage `iconSplitter.stockUpload.rf123Mark.v1` | [123RF submit](stock-upload-123rf-web.md): `{at, left, maybe}`, how far the last one got (damaged = none: FTP is looked into) | `src/stockupload/rf123mark.ts` |
| localStorage `iconSplitter.stockUpload.creativeMarket.v1`, `….creativeTitles.v1`, `….creativeOpen.v1` | [Creative Market](stock-upload-creative-market.md): answers, [prices](stock-upload-creative-auto.md) (damaged = default); short titles `{id: {title, of}}`; products of unknown end `{id: how}` (damaged = none) | `creativesettings.ts`, `creativetitles.ts`, `creativeopen.ts` |
| localStorage `iconSplitter.stockUpload.declinedCheck.v1` | [Adobe declined](stock-upload-adobe-declined.md): `{count}`, how many images back the last check looked (damaged = 100) | `src/stockupload/declinedsettings.ts` |
| localStorage `iconSplitter.stockUpload.autoUpload.v1` (Adobe Stock), `….autoUpload.shutterstock.v1`, `….autoUpload.123rf.v1`, `….autoUpload.creativeMarket.v1` | [Auto upload](stock-upload-auto.md), per stock: its settings and how far it is (step, next time, files sent, failures, last note); a state that is not whole = off | `src/stockupload/autostore.ts`; shared by all open windows |
| localStorage `iconSplitter.stockUpload.batches.v1` | 200 validated upload runs: stock/run IDs and name snapshot, timestamp, success/failure counts, cancellation flag, upload note (max 1000 characters), relative file paths, captured full paths when known, and per file a [`declined` mark](stock-upload-adobe-declined.md) (a damaged mark is dropped, not the run); [`secondTry`](stock-upload-second-attempt.md) | append-only run records, except **Remove unsuccessful uploads**, which moves refused items' files of one stock's runs to the failed count; successful file entries only; no credentials or image bytes; a full path only from the path captured for that root handle, else the relative one |
| localStorage `iconSplitter.upload.names.v1` | per-item `id → uploadName` map (`src/upload/uploadnamestore.ts`, [upload rename](upload-rename.md)) | validated + sanitized (`<= 180` chars, whole-word `_` tokens, no commas/dots) on read and write; mirrored with `workName` and `uploadName` in each item's `export.json` |

## SVG builder

| Where | What | Rules |
|---|---|---|
| `iconSplitter.svgBuilder.config.v1` | validated sheet config | one owner: `src/svgBuilder/configstore.ts` |
| `iconSplitter.svgBuilder.prefs.v1` | zoom, card open state, thumb size | display-only, validated |
| `iconSplitter.svgBuilder.prompt.v1` / `.prompts.v1` | sheet prompt and presets | no key or image bytes |
| `iconSplitter.svgBuilder.listView.v1` | library query/category/sort | display-only, validated |
| IndexedDB `builderLists` + `iconSplitter.svgBuilder.listStamps.v1` | the builder's template / artboard lists, stamped (2026-12-08, [list storage](svg-builder-list-storage.md)) | the newer copy wins at start; parsed like the localStorage lists |
| `iconSplitter.svgBuilder.artboardsView.v1` | Final artboards filters + search (2026-12-08) | display-only, `parseArtboardFilter` |
| IndexedDB `iconSplitter/handles["__svgBuilder__"]` | builder root | falls back to older roots; permission re-requested |
| shared Gemini config + key vault | endpoint/model/limits and API key | no second builder key store; masked, redacted, local |

See [the builder storage page](storage/svg-builder.md) for the full contract.
