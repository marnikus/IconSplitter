# SVG builder: the saved lists of templates and artboards

Parent: [SVG builder storage](storage/svg-builder.md) · [Register](svg-builder-register-refresh.md)

Owner: `src/svgBuilder/artboardstore.ts`, `src/svgBuilder/templatestore.ts`,
`src/svgBuilder/listbackup.ts` (the database copy and the restore at start),
`src/svgBuilder/listsaved.ts` (was the save refused?), `src/lib/svgBuilder/artboards.ts`
(`parseArtboards`), `src/svgBuilder/useBuilderBoot.ts` (`restoreLists`). Tests:
`tests/svg_builder_list_storage.test.ts`, `tests/svg_builder_list_restore_ui.test.tsx`.

**Since 2026-12-24** both lists are in the library database like everything the app saves
([state database](state-database.md)); it has no 5 MB limit, so the second copy below is made only by an app
that still runs without a database.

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

## Second report (2026-12-08): "registration was not fixed… first restart reset it"

The user's folder has 58 templates and 387 artboards — under 400, so the limit
was not their cause. A register → save → reload round trip over their real files
loses nothing (0.6 MB of JSON). The remaining way to lose it is WHERE the list
lived: localStorage, about 5 MB shared by everything this app stores (51
writers; `state/storagebudget.ts` exists because a field log of 2026-11-08
showed every write refused). A refused save leaves the last list that still
fitted, and a restart brings that back. NOT confirmed on the user's browser —
its storage could not be read from here; this is the cause the evidence leaves.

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
- Every save ALSO goes to the browser's database (IndexedDB store
  `builderLists`, no 5 MB limit) as `{ stamp, json }`. The same stamp is written
  to `iconSplitter.svgBuilder.listStamps.v1` only when localStorage really took
  the list. At start `restoreNewerLists` runs before the folder is restored: a
  database copy with a NEWER stamp replaces what localStorage brought back
  (templates first, then their artboards). A later good save has the newer
  stamp again, so an older database copy never comes back.
- The warning is shown only when BOTH places refused the save.
- Still one read at start and one list in memory; the localStorage keys are unchanged.
