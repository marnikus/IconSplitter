# Every SVG version and AI picture of an icon in the database (schema 11, 2026-12-30)

[Database](library-db.md) · [tables](library-db-linked.md) · [Generate SVG on 🗄 Database](svg-from-database.md) · [without folders](database-without-folders.md) · [choose, remove, paste](library-db-icon-parts.md)

User: *"import to DB also all SVG version and AI sources in Generate SVG tab. and store it in BD fully without folders support.
now it only support the latest selected version of SVG."*

Before, the database kept an icon's current drawing and the drawings it had **after** it was approved (`icon_versions`, the
last 20). The versions from before, and every AI picture, were only in the folders. Now the database has them too, and
Generate SVG on 🗄 Database shows them without any folder: the AI source with its original and regenerated pictures, and
every SVG version.

## Where they are kept

| What | Where | Module |
|---|---|---|
| each SVG version the pair document names, but the current one (that is the icon itself), with no limit | `icon_drawings` (icon, version → path, SVG, file size and time) in `library.sqlite` | `tools/bridge/library/iconfiles.mjs` |
| which AI picture an icon has: the AI source, the original, each finished regeneration | `icon_pictures` (icon, path → SHA-256, file size and time) in `library.sqlite` | `iconfiles.mjs` |
| the pictures' bytes, each once by its SHA-256 | `pictures` in **`pictures/library.sqlite`** beside the library (its own file, like `files/`) | `pictures.mjs` |

The pictures are a file of their own: about 13 000 pictures, 5 GB for the user's icons, must not make the library, and its
copy of every day, ten times as large. The daily safety copy (`autobackup.mjs`) is of `library.sqlite` only.

The database's own drawing of a number (`icon_versions`) wins over the one taken from a file. **Show** of an earlier version
works with both (`icons.mjs` `DRAWN_AT`).

## How they come into the database

| When | What |
|---|---|
| **⇪ Import versions + AI sources** (Generate SVG, 🗄 Database, source bar) | the listed icons, 10 per request, on the one progress bar: live counts, Cancel before the next batch, the outcome stays until ✕: taken, already there, named but not found, no longer in the database. Then the list is read again |
| an icon is saved (✓ Approve on 📁 Folders, a changed approved icon) | the helper takes that icon's files after the answer, one save after the other; a failure is only in the helper's log |

The helper reads the files itself: the folder the icon was taken from (`icons.folder`, [label](library-db-folder-label.md))
or its `_split_output`, never a path outside it, only `.svg` for versions and pictures by their type. A file is looked for in this
order (2026-12-30: 174 icons had got nothing):

1. under the path the record names;
2. from its dated folder on (`2026-11/2026-11-09/…`): a record may have other folders in front of it (`Picked/_split_output/…`);
3. for a copied icon, in the other folders the database's icons came from, but only where the AI source has exactly the size and time the
   record names (`ai.fingerprint`): the same name alone is no proof.

A style icon without its base icon in the database brings [the base's picture](library-db-icon-parts.md#the-base-picture-of-a-style) too. A file whose size and
time are the same as when it was read is not read again. **Nothing is approved, added or changed**: only icons the database
has, and not their row (no journal line, "saved at" stays). An icon whose folder is gone or not known keeps what it has.

Paths: a record may name a picture from a folder above (`Picked/_split_output/2026-11/2026-11-09/…`) and the row from inside it;
the page finds a picture by its path from the dated folder on (`library/svgroot.ts`).

## On 🗄 Database

| What | Now |
|---|---|
| AI source | shown when the database has the picture: the chosen one, the variant grid or the chips (original + each kept regeneration). [Choosing another one, 🗑 and Paste](library-db-icon-parts.md) work in the database; regenerating stays on 📁 Folders |
| SVG versions | every version the database has, as tiles or chips; **Show** makes one the icon's drawing |
| Download | the AI source picture too, when the database has it (`svg/download/downloadrows.ts`) |
| a row without imported pictures | as before: the drawing alone |

Routes: `POST /library/icons/import-files { ids }`, `POST /library/icons/picture { id, path, raw }` (`raw`: the file itself, else base64; the page takes the file, because converting the
text of many pictures stopped it for 2.5 s), and
`icons/pairs` names `pictures` (then the pair keeps its `imageVersions`) and `earlier` counts the imported versions.
The page: `lib/library/iconhistory.ts`, `library/importfiles.ts`, `svg/ImportFilesBar.tsx`, `library/packageroot.ts`
(`addPictureFile`), `svg/aivariants.ts` (`showsAiSource`). Handle: `svg-import-files`, bar prefix `svg-import-files`.

Tests: `bridge_library_icon_files` (what is taken, kept, refused; Show; the pictures file), `svg_database_files` (rows, Download, the
import's batches, Cancel and refusal, the button and its bar).
