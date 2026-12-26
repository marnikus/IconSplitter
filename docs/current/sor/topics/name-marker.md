# The marker in a name: `_0B` (2026-12-26)

[Batch folders](../batch.md) · [Selection](../selection.md) · [export names](export-naming.md) · [pair files](pair-files.md)

User: *"do not use _AI suffix in name in whole APP any more, replace it in whole
pipeline to _0B"*. The app tells a processed image from its original by a marker
at the end of the name. It was `_AI`; it is `_0B` now (zero, B).

| Step | Name |
|---|---|
| Sheet given to Batch folders | `fog_0B.png`, or still `fog_AI.png` beside `fog.png` |
| Split folder and image | `fog_0B/split_04/fog_0B_04.png`, **also when the sheet is `fog_AI.png`** |
| SVG, its versions, the pair file | `fog_0B_04.svg`, `fog_0B_04_v2.svg`, `fog_0B_04.svg.json` |
| Finished files | `fog_04.svg` / `.jpg` / `.eps`: neither marker is in them, also not in the name of a styled icon (`fog_AI_04_v3_colored_wiggle_v2` → `fog_04_v3_colored_wiggle_v2`; until this day it stayed there unless the icon had a title name) |

| Rule | Where |
|---|---|
| One place knows both markers; everything else asks it. A test reads the whole source for the old one | `lib/naming.ts` `NAME_MARK`, `parseAiName`, `markedName`, `withoutMark`, `markedStems` |
| **Old names are read for ever; the app itself never renames them.** What is made from an icon named `_AI` (a new SVG version) keeps that icon's name, so its files stay one family | `svgfile.ts` works from the image's own name |
| An icon's id has no marker in it: both spellings in one folder are the same icon, and `_0B` is the one shown | `pairing.ts` `pairId`, `beats` |
| Nor does the folder's marker count: `fog_AI/split_04` and `fog_0B/split_04` give the same id, so artboards, badges, upload history and the database still know every icon after its folder was renamed | `naming.ts` `idPath`, in `pairId` |
| So a new split never makes `fog_0B` beside a `fog_AI` that is there: it takes `fog_0B_v02` | `output.ts` `takenKey` |
| The builder makes no search word of the marker | `svgBuilder/assets.ts` `tagsOf`, `profilesOf` |
| A pair file whose path is built from the icon's name (an original without a result, an item of Upload whose source was not scanned) is looked for under `_0B`, then under `_AI`; the one that is there stays the only one | `selection/pairstore.ts` `loadPairAt` |
| Such a file lies beside the original (until this day a decision made without an open Selection tab put it into the top folder) | `selection/pairrecord.ts` `aiNameOf` |

The folder `AI source regeneration versions` is no name suffix and stays as it is.

## The user's existing files

The user, 2026-12-26: "yes" to renaming `test_process_6` and `food_batch_7`, then "rename absolutely all files" and "if some files
still contain _AI also change rules in it to _0B". Done by scripts outside the app, not by the app, for everything under
`icons testing/single`: names of files and folders, every text that has them, the `<title>` inside the drawings, the paths in the
database, and the rules of two Codex skills. Both markers are three characters, so every size stayed, and the date of every
file the app compares by it.

| To know when names or drawings are changed from outside | Why |
|---|---|
| A finished file knows its drawing by the sha256 of the drawing's text: a changed title needs the new checksum in `export.json`, `icons.export_json`, the document `upload.sourceHash`, and its first 16 letters in `icon_rows.mark`, `package_icons.drawing` and a sheet record's `icons` | `upload/hash.ts`, `library/drawingmark.ts` |
| The database keeps the drawing before as a version whenever `icons.svg` changes: its triggers are put away for that one step | `tools/bridge/library/links.mjs`, trigger `icon_redrawn` |
| A folder cannot be renamed while an Explorer window shows one below it | Windows |

**Not changed:** archives, `.git`, and the app's own reading of `_AI`: a sheet from elsewhere may still be called so.

Tests: `name_marker`, `naming`, `output_plan`.
