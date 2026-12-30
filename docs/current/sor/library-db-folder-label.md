# The folder an icon came from is a label (2026-12-28)

[Library database](library-db.md) · [without folders](database-without-folders.md) · [groups](library-db-groups.md) · [filters](list-selection-filters.md)

User: *"now it can keep it as a label from the folder it was taken from and added to the DB."*

`icons.folder` (schema 10) is the full path of the **opened folder** the icon was saved from, or its name when the path is not
known. It is only a text: nothing is looked up there, and the folder may be gone.

- Saved with every approval (`library/takenfrom.ts`). A save that knows no path keeps the one there is.
- Older icons got theirs once, when the database was opened with schema 10 (`folders.mjs`): from the kept lists of the folders
  (`files/<name>.sqlite`), the folder that has this very source file. An icon in none of them has the folder's name only.
- The place inside it stays in `source_path`, as before.

**Filter "Folder"** (`builder-filter-folder`, `upload-filter-folder`, in Generate SVG the folder filter): several can be chosen;
the last part of the path is shown, the whole path as its tooltip; two folders with the same last part show more of it
(`lib/folderlabel.ts`, `ui/FolderLabelFilter.tsx`). It is hidden while all icons have the same label.

Tests: `bridge_library_icon_folders`, `folder_label_filter`.
