# SVG builder: the saved lists of templates and artboards

Parent: [SVG builder storage](storage/svg-builder.md) · [Register](svg-builder-register-refresh.md)

Owner: `src/svgBuilder/artboardstore.ts`, `src/svgBuilder/templatestore.ts`,
`src/svgBuilder/listsaved.ts` (was the save refused?), `src/lib/svgBuilder/artboards.ts`
(`parseArtboards`). Test: `tests/svg_builder_list_storage.test.ts`.

## The problem (2026-12-08, user)

"Just registered the new artboard, but after restart it is gone and I should
register it again after each restart."

- The app keeps ONE JSON list of final artboards in the browser
  (`iconSplitter.svgBuilder.artboards.v1`) and reads it once at start. Register
  is only for folders made or changed outside the app; a registered artboard is
  meant to stay in that list.
- The list was cut to 400 entries (`ARTBOARD_LIMIT`) on every save AND every
  read. ＋ Artboard refused the 401st with a message; 🗂 Register did not check
  and added it — in memory only. The save dropped it without a word, so every
  restart lost it and every Register found it "new" again.
- A second silent loss of the same kind: a save the browser refused (storage
  full or blocked) was swallowed by `writeKey`.

## The rule now

- No count limit on artboards (templates lost theirs 2026-11-23). ＋ Artboard and
  the batch add no longer stop at 400.
- Both lists are saved with a verified write that makes room first
  (`state/storagebudget.ts` `writeWithRoom`: rebuildable caches go before user
  data is refused). `saveArtboards` / `saveTemplates` answer true / false.
- A refused save is remembered by `listsaved.ts` and shown above the Final
  artboards list (`builder-save-problem`) until a save works again: what was not
  saved, why (full / blocked), and that the sheets' own files are untouched —
  🗂 Register reads them back.
- Nothing else changes: one read at start, one list, the same key.
