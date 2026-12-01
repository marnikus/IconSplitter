# SVG Builder — Register refreshes from files (2026-12-01)

Follows the Register section of the builder docs. Owners:
`lib/svgBuilder/registerplan.ts`, `actions/register.ts`,
`lib/svgBuilder/presetjson.ts` (`resolveIcons`), `lib/svgBuilder/sheetsync.ts`
(`acceptedWhenValid`), `lib/svgBuilder/metadata.ts` (`acceptAllValid`),
`actions/artboardmetaedit.ts`, `upload/renameexport.ts` (`fitStemToDir`).
Tests: `svg_builder_register_refresh`, `svg_builder_register_sync` (the
hand-made folder flow), `export_stem_fit`, `svg_builder_sheet_sync`.

## Refresh

- **Checked templates are read again.** 🗂 Register with templates checked
  reads THEIR `template.json` and every `sheet.json` / `metadata.json` of
  their artboards again, whatever the app's fingerprints say (`force`). A
  plain Register (and the automatic one) still reads only files changed
  outside the app.
- **A name beats a stale id.** In `sheet.json` an icon entry is
  `{ "name", "id" }`. A person edits the name and leaves the id: when the name
  is another icon's name, that icon is meant. A name that matches nothing
  leaves the id's icon.
- **Unreadable edits are said.** An edited file that is not valid JSON is
  listed in the toast (`plan.unreadable`) instead of being skipped silently.

## Metadata from files

Metadata that arrives in a file — a new artboard folder's `metadata.json` (or
its `sheet.json` metadata), or an edited `metadata.json` — and passes
validation is **accepted as it arrives**. Invalid metadata stays a draft / an
edit for the user to fix.

**✓ Accept metadata** (`builder-accept-metadata`, beside Register) accepts
every valid draft of the checked artboards, else of the checked templates'
artboards, else of the open one. Invalid ones are left and counted in the
toast.

## Export name the folder can write

The browser writes `<name>` through a temporary `<name>.crswap` twin (7
characters more) and Windows allows 260. `fitStemToDir` now probes with the
twin's length, shortens the working name too when a hand-made folder makes it
too long, and ends at `sheet` rather than returning a name that cannot be
written. Working names of at most 48 characters are trusted without a probe.
