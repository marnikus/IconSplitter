# The folder an icon came from is a label (2026-12-28)

[Library database](library-db.md) · [without folders](database-without-folders.md) · [groups](library-db-groups.md) · [filters](list-selection-filters.md)

User: *"now it can keep it as a label from the folder it was taken from and added to the DB."*

`icons.folder` (schema 10) is the full path of the **opened folder** the icon was saved from, or its name when the path is not
known. It is only a text: nothing is looked up there, and the folder may be gone.

- Saved with every approval (`library/takenfrom.ts`). A save that knows no path keeps the one there is.
- Older icons got theirs once, when the database was opened with schema 10 (`folders.mjs`): from the kept lists of the folders
  (`files/<name>.sqlite`), the folder that has this very source file. An icon in none of them has the folder's name only.
- The place inside it stays in `source_path`, as before.

**Since 2026-12-30 the label is neither shown nor used on 🗄 Database.** It gave each icon its first
[group](library-db-groups.md), once. It is still saved and kept, and nothing reads it there. The Folder filter of the database
(`lib/folderlabel.ts`, `ui/FolderLabelFilter.tsx`) is gone; the [Group filter](library-db-groups.md#on-screen) takes its place.

Tests: `bridge_library_icon_folders`.
