# The previews of Generate SVG on 🗄 Database: choose, remove, paste (schema 13, 2026-12-30)

[Every version and AI picture](library-db-icon-files.md) · [Generate SVG on 🗄 Database](svg-from-database.md) · [Paste on 📁 Folders](svg-clipboard-paste.md) · [tables](library-db-linked.md)

User, after ⇪ Import versions + AI sources: *"I expected to see exactly the same previews with selecting variants, the same
functionality but inside the DB."*

## What a preview does

| In a row | On 🗄 Database | Undo |
|---|---|---|
| click on an AI source tile or chip | it is the icon's AI source (`pair.imagePreferred`) | as on 📁 Folders: a click on the other one |
| click on an SVG version | it is the icon's drawing; sheets and finished files follow ([since 2026-12-28](svg-from-database.md)) | the same |
| 🗑 on the AI source | the regenerated picture shown leaves; the original takes its place. None on the original | one step |
| 🗑 on the SVG | the version shown leaves; the newest other one takes its place and is the icon's drawing. The only drawing is refused: ✕ or Remove takes the icon out | one step |
| 📋 Paste on an AI picture | the clipboard's PNG takes its place, for the icon and its styles | one step |
| 📋 Paste on the SVG | the clipboard's checked SVG code is the icon's drawing, same version number, like an edit | one step |
| Base · Stroke on a style row | the base icon's AI source; it follows a choice made there | |

Not on 🗄 Database: everything that makes new pictures or drawings (Regenerate, Regenerate image) and the marks ⚠ ↺. An icon that
was taken out (the row says *declined*) is not changed: ✓ brings it back first.

## In the database

Nothing is destroyed. `iconparts.mjs`:

| Change | What is written |
|---|---|
| a version or picture taken out | one line in `icon_parts_out` (icon, `svg` or `picture`, number or path); `icons/pairs` leaves it out. Its drawing and bytes stay |
| pasted picture | the picture's new SHA-256 in `icon_pictures` for the icon and its styles (same path, same picture before); the old bytes stay. File size and time stay too, so an import does not take the old file again |
| AI source chosen | `imagePreferred` in `pair_json`; "saved at" stays |

Each change is **one line of the journal** (kind `icon-part`), with what is needed to go there and back. Undo, Redo
(`part-step`, by the line's number) and **Revert** in the History window use the same line. A number that is drawn anew, or a file that
was imported with another content, is there again (triggers on `icons`, `icon_drawings`, `icon_pictures`).

Routes: `icons/source { id, version }` (null = the original), `icons/part-out { id, kind, name, show? }`, `icons/picture-put { id, path,
base64 }` (PNG only), `icons/part-step { seq, back }`.

## The base picture of a style

Generate SVG shows a style beside its base. When the base icon is in the database, the preview is its AI source. When it is not
(never approved, or under another id since its folder was moved), the import keeps the base's main picture with the style
icon: found by the names, as the app finds a style's file (`<stem>[_v2]_<style>.png` in `_<style>/` beside `<stem>.svg.json`), stored
under a path the style's record does not name (`basepicture.mjs`; page: `SvgSource.basePath`).

## Page

`svg/databaseparts.ts` (all of it), called by the owners of 📁 Folders when the list is the database's: `imagechoice.ts`,
`versionremove.ts`, `pasteoverwrite.ts`. `svg/clipboardread.ts`: what the clipboard must hold, for both. `lib/library/iconparts.ts`:
the routes. Undo entry `iconParts` (`state/apply.ts`), only on 🗄 Database (`svgBuilder/sheetworld.ts`). A pasted picture is drawn again under
every path a row may name it by (`library/svgroot.ts` `picturePaths`).

Tests: `bridge_library_icon_parts` (helper), `svg_database_variants` (the real rows on the real database, the folder deleted first).
