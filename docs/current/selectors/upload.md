# SVG to upload — UI selectors

Selector priority: **semantic** (role / label / text) > **structural** (parent / child) > **class fragment** (last resort). See [shared selector rules](shared.md#i-selector-object-structure--for-every-element).

**Detail pages:** [filters, bulk bar, rows, status](upload-list.md) · [settings and metadata dialogs](upload-dialogs.md) · [row badges](upload-row-badges.md).

## R. SVG to upload — `src/upload/*` (verified 2026-10-07)

Source: `UploadControls.tsx`, `UploadBulkBar.tsx`, `UploadList.tsx`,
`UploadRow.tsx`, `UploadMetaFields.tsx`, `UploadSettingsDialog.tsx`,
`UploadPreview.tsx`, `UploadPanel.tsx`. The panel root carries both `svg` and
`up` classes, so the whole Generate SVG look applies; `.up-*` CSS adds the row
grammar with the expandable metadata detail, the package-status badge colours
and the settings dialog's inherited/overridden markers.

Export settings popup (2026-11-19): `upload-dialog-backdrop` → `upload-dialog-card`
(`section.svg-modal`, the shared `ui/exportmodal.tsx` shell the sheet builder's
Export settings renders too) → `.svg-modal-head h2#upload-dialog-title` +
`upload-set-close`; `.svg-modal-body` holds every row.

Source bar (always rendered — `upload-open-folder` is the one way in on 📁 Folders;
`upload-root-empty` / `upload-unsupported` are the two empty states):

| Test id | Element | Notes |
|---|---|---|
| `upload-open-folder` | green `Open folder` button | the shared control (I-44), offered whether or not a root is loaded; `upload-root-empty`'s button is `upload-open-folder-empty` |
| `upload-folder-path` | read-only path row | the picked folder's **complete path**, full-width below the bar (I-46) |
| `upload-rescan` | `↻ Rescan` | re-walks the root (busy label while scanning) |
| `upload-database-row`, `-wait`, `-again` | on 🗄 Database | the database's file in place of the path row, no `upload-open-folder`, no Location ([contract](../sor/upload-only-database.md)) |
| `upload-scope-copy` | text | "Approved SVGs only · recursive · N icons" |
| `upload-audit` | text | the scan's one audit line: rows · SVG files · pairs not listed · corrupt pair files |
| `upload-count-{icons,processed,partial,failed,stale}` | counter chips | live counts; a failed run counts even with record null |

Metadata prompt panel (`upload-prompt-panel`, its own section beside the Gemini
card — never inside it) and the provider card:

| `upload-prompt-copy` | text | "Metadata prompt · saved locally · default/custom" |
| `upload-prompt-reset` | link | restores the documented default prompt |
| `upload-prompt` | `textarea` | the EDITABLE prompt the one confirmed request carries and the export record names |
| `upload-prompt-note` | note | stored locally · the validator still enforces the default prompt's rules |
| `upload-preset-list` | `select` | saved prompt presets ("Pick a saved prompt (N saved)") |
| `upload-preset-quick-load` / `upload-preset-delete` | buttons | act on the picked preset; disabled until one is picked |
| `upload-preset-name` / `upload-preset-save` | input + button | Save as: a named snapshot of exactly the editor's text |
| `upload-settings-open` | button | opens the global-defaults settings dialog — it lives in the bulk bar BESIDE THE ZOOM controls (`upload-bulk-right`) |
| `upload-bulk-right` | container | the bulk bar's action half: preview background, zoom, export settings, progress, the bulk actions |
| `upload-provider-card` | card | minimizable via `upload-provider-toggle` (`aria-expanded`) |
| `upload-provider` / `upload-limits` | text | "Gemini · metadata generation" / "{timeout}s timeout · N retries · N parallel" |
| `upload-provider-grid` | grid | Model, Endpoint (full-width row), Timeout, Retries, Parallel — one contained grid |
| `upload-model` / `upload-endpoint` | `input` | the model id (verified default `gemini-3.1-flash-lite`) and the base URL |
| `upload-provider-check` | row | the model check: `upload-model-check` + `upload-model-state` |
| `upload-model-check` | `button` | asks the provider's own model list; never substitutes the configured id |
| `upload-model-state` | `p[data-state]` | the check's one line: `idle` / `checking` / `found` / `missing` / `failed` |
| `upload-timeout` / `upload-retries` / `upload-concurrency` | `input[type=number]` | clamped at the moment of change (5–900 s, 0–5, 1–8) |
| `upload-key-state` | button | masked key, with the honest state AND its origin: "Gemini API key secured locally" / "Gemini key kept for this session only" / "Storage could not be read" / "No Gemini API key yet"; opens the editor |
| `upload-key-mask` / `upload-key-note` | rows of `upload-key-state` | the masked key above "stored in IndexedDB · masked in the UI · redacted from logs · excluded from exports"; a session-only key says "browser storage refused it — paste again after a reload", an unreadable store says "this device's storage is unreadable here (private mode?)" |
| `upload-key-forget` | button | shown only while a key is in hand; deletes the stored key from this device (the one deliberate way to clear it) |
| `upload-key-input` / `upload-key-save` / `upload-key-cancel` | editor | `input[type=password]`, `aria-label="Gemini API key"`; `upload-key-save` is `disabled` while the field is empty (an empty Save never erases the stored key) |
| `upload-provider-note` | note | endpoint · the key travels in the `x-goog-api-key` header only · each icon's image is sent only inside the one request you confirm · nothing is ever uploaded automatically |

Progress header and cross-tab shell handles: [shared process progress](../sor/process-progress.md#handles).

Embedded JPEG/EPS carriers, repair and independent upload test page: [stock file metadata](../sor/upload-file-metadata.md).

Icon Name (2026-11-08), owned by `UploadMetaFields.tsx`: `upload-meta-name-{id}`
is the labeled "Icon Name" text input under Tags (no Copy button). It holds the
one-word `Name:` answer and is replaced when metadata is regenerated; use
`upload-meta-accept-{id}` to persist edits. The Creator/Copyright inputs
(`upload-meta-creator-{id}`, `upload-meta-copyright-{id}`) were removed from the UI.

Global **✓ Accept metadata (N)**: `upload-meta-accept-selected` accepts existing
metadata for checked icons only (invalid drafts stay unaccepted, no paid calls).
[Acceptance handles](upload-list.md#global-metadata-acceptance).


Automatic non-uniform-stroke repair adds no UI control or confirmation. The real
row preview (`upload-prev-{id}`) shows the prepared vectors and does not render
`upload-prev-{id}-note` as unavailable for a successfully repaired stroke.
[Detection, source-width/final-width policy and regression owners](../sor/upload-auto-repair.md#non-uniform-stroke-transforms).

The format rows in the settings dialog (SVG/JPEG/EPS flags, `upload-set-eps-converter`,
JPEG `upload-set-{mp,mp-match,mp-note}`, `upload-set-quality`, optimize/expand/rescale,
`upload-set-formats-warning`) are the ONE shared sheet `src/ui/exportsheet.tsx`; the
sheet builder's dialog renders the same component under `bld-set-*` (2026-11-19).
The MP note names the real px — `the JPEG is the artboard itself: 1024×576 px …`,
or the rescaled px while the rescale box is on.

The finished files in the library database (2026-12-25, [contract](../sor/library-save-to-db.md)): `upload-db-{id}` in the
Package cell — "✓ In DB" (text), "Not in DB · save", "↻ Changed · save to DB", "↻ No EPS · save to DB", "Not saved — …" (buttons);
`upload-save-db` "🗄 Save to DB (N)" after `upload-export-selected`; its bar `upload-database-progress-*`.
On an artboard row of the SVG builder, on 🗄 Database only: `builder-db-{id}`, the header button `builder-save-db`, the bar `builder-export-*`.

Small preview (2026-12-26, [contract](../sor/upload-small-preview.md)): `upload-sheet-toggle` (`aria-pressed`) opens `upload-sheet`; its bar and sheet have the ids of [Generate SVG's](svg-generation-list.md)
under `upload-sheet-` (`-size-{96…512}`). Tools of the pointed icon: `upload-sheet-tools` with the row's ids under `upload-sheet-`, and `upload-sheet-show-{id}` (☰ Row).

## Files that are not of the current icon

`upload-links` and its parts, `file-links-list`: [finished files linked to their icon](../sor/library-file-links.md); `upload-files-follow`: [made again by themselves](../sor/library-sheets-follow.md).
