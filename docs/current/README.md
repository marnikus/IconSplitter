# Current docs — router

Start at [AGENTS](../../AGENTS.md). Pick a task row. Pages ≤ 9 KB.

## 1. Task read packs

| Task | Start (behaviour → handles) | Detail, only if touched | Invariants |
|---|---|---|---|
| Single sheets | [sor/sheets](sor/sheets.md) → [selectors/sheets](selectors/sheets.md) | — | [core](sor/invariants/core.md) |
| Combined folders (＋ Add folder, every tab) | [sor/combined-folders](sor/combined-folders.md) | — | — |
| Builder: artboards keep their icons | [sor/svg-builder-keep-icons](sor/svg-builder-keep-icons.md) · [deleted icons](sor/svg-builder-deleted-icons.md) | — | — |
| Builder: scan speed | [sor/svg-builder-scan-speed](sor/svg-builder-scan-speed.md) | — | — |
| Test speed on a dev machine | [sor/test-harness-speed](sor/test-harness-speed.md) | — | — |
| Builder: Register refresh, accept metadata | [sor/svg-builder-register-refresh](sor/svg-builder-register-refresh.md) | — | — |
| Builder: finding — icons missing on merged sheets | [sor/svg-builder-missing-icons-2026-12-01](sor/svg-builder-missing-icons-2026-12-01.md) | — | — |
| Batch folders | [sor/batch](sor/batch.md) → [selectors/batch](selectors/batch.md) | [four-point](sor/topics/four-point-batch.md) · [export names](sor/topics/export-naming.md) · [`_0B` in names](sor/topics/name-marker.md) | [batch](sor/invariants/batch.md) |
| Selection V2 | [sor/selection](sor/selection.md) → [selectors/selection](selectors/selection.md) | [pair files](sor/topics/pair-files.md) | [selection](sor/invariants/selection.md) |
| Generate SVG | [sor/svg-generation](sor/svg-generation.md) → [selectors/svg-generation](selectors/svg-generation.md) | [results](sor/svg-generation-results.md) · [download](sor/svg-download.md) · [prompts](sor/svg-generation-prompts.md) · [runs](sor/svg-parallel-runs.md) · [web](sor/svg-web-generation.md) · [editor](sor/svg-path-editor.md) · [tailcut](sor/svg-tail-cutter.md) · [zoom](sor/preview-zoom.md) · [small preview](sor/svg-small-preview.md) · [on 🗄 Database](sor/svg-from-database.md) · [paste](sor/svg-clipboard-paste.md) · [list](selectors/svg-generation-list.md) · [rows](selectors/svg-generation-list-rows.md) · [run](selectors/svg-generation-run.md) · [dialogs](selectors/svg-generation-dialogs.md) | [svg](sor/invariants/svg.md) · [run](sor/invariants/svg-run.md) |
| AI-source image edits | [sor/svg-image-edits](sor/svg-image-edits.md) → [selectors/svg-image-edits](selectors/svg-image-edits.md) | [storage](sor/storage/svg.md) · [auto apply](sor/svg-image-auto-apply.md) · [variant grid](sor/ai-variant-grid.md) → [selectors](selectors/ai-variant-grid.md) | [I-71/I-72](sor/invariants/svg-image-edits.md) |
| SVG to upload | [sor/upload](sor/upload.md) → [selectors/upload](selectors/upload.md) | [response](sor/upload-response.md) · [settings](sor/upload-settings.md) · [presets](sor/upload-settings-presets.md) · [metadata](sor/upload-metadata.md) · [export](sor/upload-export.md) · [rename](sor/upload-rename.md) · [rename speed](sor/upload-rename-speed.md) · [small preview](sor/upload-small-preview.md) · [path limit](sor/upload-export-paths.md) · [EPS](sor/upload-eps.md) · [list](selectors/upload-list.md) · [dialogs](selectors/upload-dialogs.md) | [upload](sor/invariants/upload.md) |
| SVG builder | [sor/svg-builder](sor/svg-builder.md) → [selectors/svg-builder](selectors/svg-builder.md) | [index](sor/svg-builder-index.md) · [presets](sor/svg-builder-presets.md) · [quick edit](sor/svg-builder-quickedit.md) · [editing](sor/svg-builder-editing.md) · [owners](sor/owners/svg-builder.md) · [storage](sor/storage/svg-builder.md) · [tests](sor/tests/svg-builder.md) | [shared](sor/invariants/shared.md) |
| Upload (FTPS) | [sor/stock-upload](sor/stock-upload.md) → [selectors/stock-upload](selectors/stock-upload.md) | [helper](sor/bridge-helper.md) · [limit](sor/stock-upload-limit.md) · [small preview](sor/upload-small-preview.md) · [older files](sor/stock-upload-old-files.md) · [all files or none](sor/stock-upload-complete-files.md) · [123RF](sor/stock-upload-123rf.md), [its submit](sor/stock-upload-123rf-web.md), [second attempt](sor/stock-upload-second-attempt.md) · [Shutterstock](sor/stock-upload-shutterstock.md), [its submit](sor/stock-upload-shutterstock-web.md) · [Creative Market](sor/stock-upload-creative-market.md), [prices, Auto upload](sor/stock-upload-creative-auto.md) · [factory](sor/stock-upload-factory.md) · [Adobe submit](sor/stock-upload-adobe-web.md) · [Adobe declined](sor/stock-upload-adobe-declined.md) · [Auto upload](sor/stock-upload-auto.md) · [target options](sor/stock-upload-target-options.md) · [Getty web selectors](selectors/stock-upload-getty-web.md) · [history behavior](sor/stock-upload-history.md) · [history selectors](selectors/stock-upload-history.md) | [I-80/I-81](sor/invariants/upload.md) |
| Shell / log / undo | [sor/shared](sor/shared.md) → [selectors/shared](selectors/shared.md) | [undo](sor/topics/state-history.md) · [log](sor/topics/log.md) · [keys](sor/topics/secret-store.md) · [list search](sor/list-search.md) · [filters](sor/list-selection-filters.md) · [created range](sor/list-created-range.md) · [changed](sor/list-changed-filter.md) · [lazy previews](sor/lazy-previews.md) · [scan speed](sor/scan-performance.md) · [folder reading](sor/folder-reading.md) | [shared](sor/invariants/shared.md) |
| Where settings, presets, histories are saved | [sor/state-database](sor/state-database.md) | [JSON files](sor/state-files.md) · [storage map](sor/STORAGE.md) · [databases](sor/library-db-manage.md) | `state_database`, `state_database_ui`, `state_no_browser_storage` |
| Library database (SQLite, helper) | [sor/library-db](sor/library-db.md) | [manage](sor/library-db-manage.md) · [row note](sor/library-db-note.md) · [Save to DB](sor/library-save-to-db.md) · [Remove without a file](sor/remove-without-file.md) · [icon leaves](sor/library-icon-leaves.md) · [✎ Edit from a list](sor/edit-from-lists.md) · **[🗄 Database without any folder](sor/database-without-folders.md)**: [groups](sor/library-db-groups.md), [Generate SVG](sor/svg-from-database.md), [SVG to upload](sor/upload-only-database.md), [folder label](sor/library-db-folder-label.md), [every version and AI picture](sor/library-db-icon-files.md), [change one](sor/library-db-icon-parts.md) · [tables, linked sheets](sor/library-db-linked.md), [the database's own sheets](sor/library-db-sheets.md), [linked files](sor/library-file-links.md), [files follow their icons](sor/library-sheets-follow.md), [who saves icons](sor/library-icon-edit.md) · [speed](sor/library-db-speed.md) · [helper](sor/bridge-helper.md) · [storage](sor/STORAGE.md) | `bridge_library_db`, `bridge_library_icon_files`, `svg_database_files`, `svg_database_variants`, `bridge_library_speed`, `library_file_links`, `library_icons_follow`, `library_mode`, `database_no_folders`, `tabroot_database_gate`, `svg_database_list`, `svg_database_work`, `icon_indexing_database`, `folder_label_filter`, `upload_save_to_db`, `upload_only_database`, `svg_builder_save_to_db`, `svg_builder_sheets_follow`, `svg_builder_saves_no_icons`, `svg_builder_two_worlds`, `bridge_library_linked_sheets` |
| Performance popup, load of the PC | [sor/performance](sor/performance.md) → [selectors/shared](selectors/shared.md#performance) | [helper](sor/bridge-helper.md) | `perf_*` |
| Root paths / folders | [path invariants](sor/invariants/paths.md) | [capture](sor/invariants/paths-capture.md) · [scope](sor/invariants/paths-scope.md) | — |
| Docs only | this page + [RULE 17](rules/DOCS_AND_SAFETY.md) | — | — |

## 2. Lookups (open one row)

| Need | Index → area page |
|---|---|
| What the app is | [seven-mode overview](sor/OVERVIEW.md) |
| Which source file owns X | [owner map](sor/OWNERS.md) |
| Storage key or file | [storage map](sor/STORAGE.md) |
| Which test covers X | [test index](sor/TESTS.md) |
| An I-n ID | [ID lookup](sor/invariants/README.md) |
| A RULE n | [RULE 1–25 index](AGENT_RULES.md) → [behaviour](rules/BEHAVIOR.md) · [quality](rules/QUALITY.md) · [gates](rules/QUALITY_GATES.md) · [docs/privacy](rules/DOCS_AND_SAFETY.md) |
| Selection speed / gestures | [performance](sor/selection-performance.md) |
| Commands and gates | [Code Verification](CODE_VERIFICATION.md) · [ratchet](VERIFICATION_RATCHET.md) |
| Harness / speed evidence | [test harness](TEST_HARNESS.md) |

## 3. Conventions

- `name.md` links to `name-<part>.md` and back; `owners/`, `storage/`, `tests/`, `invariants/`: one page per area.
- Link to each fact's one owner; split pages above 9 KB into `-<part>` siblings (RULE 17/18).
- [SYSTEM_OF_RECORD](SYSTEM_OF_RECORD.md) and [UI_SELECTORS](UI_SELECTORS.md): legacy anchors only.

## 4. Do not load

`QUALITY_RECHECK.md` (append-only, never read), `docs/archive/**`, `design/**/*.html`, `dist/`. [Deep dives](sor/topics/README.md) are background; current contracts win.
