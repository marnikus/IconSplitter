# Finished files linked to their icon (schema 7, 2026-12-26)

[Linked database](library-db-linked.md) · [Finished files](library-db-packages.md) · [Upload: older files](stock-upload-old-files.md) · [Remove without a file](remove-without-file.md)

User: *"direct link connection with approved, declined icons in DB table. So after changes show me which single artboards in
SVG to upload and in Upload also was updated or deleted, to automatically ask me remove them now or update to a newest without
losing the badges and other connections in app"*; *"if it is impossible to link old exported files … research all old work and
find out for user if this artboard was made from current or old icons so he can update to newer or remove"*.

## The link

`package_icons` (`package_id`, `icon_id`, `version`, `drawing`, `made_at`): which icon each finished file (`packages`) was made
from and which drawing it shows (16 letters of the SVG's sha256). A sheet has one line per icon on it. **Triggers** on
`packages` keep it true, whatever writes to the file; below schema 7 `linkFilesFirst` links every file there is, once
(1,686 files: 0.2 s). The view `package_links` compares it with `icons` and `removed_icons`:

| State | Meaning |
|---|---|
| `current` | the icon's drawing is the one the files show |
| `older` | the icon was redrawn since |
| `declined` | the icon was taken out: declined, or its approval taken back |
| `unlinked` | the database never had this icon |
| `unknown` | the record names no drawing (a sheet from before 2026-12-26) |
| `none` | an approved icon that has no finished files (2027-01-01); only in the answer to the app, which [makes them](library-sheets-follow.md) |

`POST /library/packages/links { also? }` → `{ links, current }`: only what is **not** current, and the number of the
rest; `also` = drawings wanted though current ([exports with lines missing](upload-geometry.md)). Kept ready: 44 ms the first
time, 18 ms after a save. `POST /library/packages/records { ids }` → whole records; `came`: the export
record an icon without finished files came with.

## The bar in SVG to upload and Upload

It comes by itself above the list, on 🗄 Database, and follows every save, decision and removal at once
(`library/FileLinksBar.tsx`, `library/filelinks.ts`).

| Part | Does |
|---|---|
| `{upload,stock}-links` | how many of each kind |
| `-links-update` ↻ Update n to the newest | older ones and those with lines missing, [made by themselves](library-sheets-follow.md) since 2026-12-28: asked only when that failed |
| `-links-remove` 🗑 Remove n from the database | those of icons not approved any more |
| `-links-show` | the list: the files' picture → the icon's now, the reason, `file-link-update-<id>`, `file-link-remove-<id>`; `file-links-more`. The name (`file-link-open-<id>`) is a link and `file-link-edit-<id>` a button: [✎ Edit](edit-from-lists.md) opens the sheet, or the icon if the database has it (2026-12-29) |
| `-links-later` Not now | one quiet line (`-links-quiet`, `-links-again`) until something new is found; remembered (`iconSplitter.library.fileLinksNotNow.v1`) |
| `-links-progress`, `-links-stop` | Update at work |
| Nothing to say | "✓ All 1,683 finished files are of the current icons" |

- **Update** (`library/filework.ts`, `upload/filesupdate.ts`) makes the SVG and EPS again from the database alone: the icon's
  drawing now, and the files' **own record** for all the rest — settings with shadow, badge and size guide, local settings,
  title, keywords, accepted text, file name. The id stays, so do badges and upload history. No AI request. The files made
  before stay in 🕘 History. Rehearsed: 40 real files made again from the same drawing were the same byte for byte.
- **Remove** takes the finished files out, one Undo step (`libraryFiles`). The icon, its decision and its badges stay.
- Both wait: refused while an upload, an export or a save runs.
- The files in the user's folders are never written or deleted here.
- Files of a redrawn icon, a **sheet**'s and a single icon's, [are made again by themselves](library-sheets-follow.md): the bar names only what needs the user (a
  declined icon, files that cannot be made).

## A declined icon

An icon that is taken out, declined or for review, takes its finished files with it, and the sheets that have no other icon ([what goes with an icon](library-icon-leaves.md)).
Files left from before that rule are asked about in the bar. Upload marks the row
"✗ Its icon was declined — it will not be uploaded" (`stock-declined-icon-<id>`); ⇪ Upload, the factory and ⏱ Auto upload leave
it out (`lib/stockupload/deletedgate.ts`), and so a sheet with an empty cell or whose files still show a declined icon.

## Old work

An `unlinked` icon is not looked for in a folder (2026-12-28; before, `library/findicons.ts` did): approve it on 📁 Folders and it
is in the database and so linked, or remove its files in the list. A decision made on 📁 Folders reaches the database by itself.

## Tests

`bridge_library_file_links` (table, triggers, first linking, states), `library_file_links` (bar, update, remove, Undo, what can be opened, the
tab), `stockupload_old_files` (marks, gate, confirmation), `svg_preview_stroke` (`seenAt`: thin lines in the list).
