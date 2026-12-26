# Owners — SVG to upload

Choose the row for your change, then open that source file. Part of the [owner map](../OWNERS.md).

| Layer | Files | Owns |
|---|---|---|
| Upload pure rules | `src/lib/upload/settings.ts`, `src/lib/upload/settingslocal.ts`, `settingsnumbers.ts`, `settingsfingerprint.ts`, `formats.ts`, `shadow.ts`, `cornerbadge.ts`, `src/svg/templates/editable-stroke-width.svg`, `src/lib/upload/artboard.ts`, `src/lib/upload/geom.ts`, `src/lib/upload/geom/matrix.ts`, `src/lib/upload/geom/seg.ts`, `src/lib/upload/geom/arc.ts`, `src/lib/upload/geom/path.ts`, `src/lib/upload/geom/bounds.ts`, `src/lib/upload/geom/visibility.ts`, `src/lib/upload/geom/stroke.ts`, `src/lib/upload/geom/expand/offset.ts`, `src/lib/upload/geom/expand/offsetcheck.ts`, `src/lib/upload/geom/outline.ts`, `src/lib/upload/geom/ops.ts`, `src/lib/upload/geom/shapes.ts`, `src/lib/upload/geom/bakeshape.ts`, `src/lib/upload/bake.ts`, `src/lib/upload/strokeglobal.ts`, `src/lib/upload/restyle.ts`, `src/lib/upload/place.ts`, `placefallback.ts`, `viewrepair.ts`, `hash.ts`, `src/lib/upload/prepare.ts`, `src/lib/upload/meta.ts`, `src/lib/upload/gemini.ts`, `src/lib/upload/embed.ts`, `src/lib/upload/jpeg.ts`, `src/lib/upload/optimize.ts`, `src/lib/upload/epspath.ts`, `src/lib/upload/eps.ts`, `src/lib/upload/raster.ts`, `src/lib/upload/export.ts`, `src/lib/upload/svgdom.ts`, `src/lib/upload/clean.ts`, `src/lib/upload/cleandom.ts`, `src/lib/upload/svgclean.ts`, `src/lib/upload/svgtidy.ts` | settings domain (defaults/overrides/effective/fingerprint, the two paints — `readPaint(value, sentinel)`, `isTransparent`, `flattenColor` — with their clamps, plus per-icon template Shadow and corner-badge geometry with enabled-only fingerprints; `artboard.ts` = the artboard's content/preset/custom modes with their clamps and presets), 96 DPI source-length reading + padded fit + pinned-artboard fit (scale, letterboxed offsets, exact pinned px) + integer 15.1 MP targets, the matrix/segment/arc/path primitives, visible bounds incl. strokes/caps/joins/CTM (unsupported named, never guessed), stroke inheritance, the geometry bake (`bake.ts`: every transform into the coordinates, named refusals; `geom/outline.ts`: the ONE outline model — shapes + full path grammar as absolute move/line/cubic/close ops, affine transform, SVG `d` writer; `geom/bakeshape.ts`: which element survives which matrix), sha256, export-SVG preparation (export copy only: `place.ts` = the clone-bake-restyle-measure placement loop with `shippedBounds`/`insideArtboard`, `restyle.ts` = the stroke width written verbatim + colour restyle, `prepare.ts` = clean → place → viewBox-only root with the artboard rect always first, then `strokeglobal.ts`: each stroke property defined once — on the root when the shapes agree, on the stroked shape otherwise, never on a container), the exact metadata prompt + deterministic parse/validate + fingerprint, the verified Gemini client (endpoint/model/auth header/request builder/readers/classification), SVG `<title>/<desc>` + keyword embed/readback, XMP APP1 + IPTC APP13 JPEG embed/readback + SOF reader + verifyJpeg, the SVGO wrapper (recorded version/config/hashes), the EPS PostScript path writer over the outline model + genuine subset writer + verifier, direct vector rasterization with background flatten + decode-back verification, the export record schema v1 + stage planner, the DOM helpers the clean policy shares (`svgdom.ts`: element/attribute/reference readers), and the clean export policy itself — `clean.ts` = the rules as one violation list (`verifyExportSvg`), `cleandom.ts` = the rebuilding pass that satisfies them (fold paint-only stylesheets, drop naming and foreign vocabulary, keep a referenced id under a minimal generated name, SVG 1.1 root), and the clean copy both exporters ship (`svgclean.ts` = policy + tidy + rounding, `keepSize` for a sheet's px; `svgtidy.ts` = dead `color`, inherited/initial paint, bare `<g>`, empty containers, whitespace, `xlink:href`) |
| Upload feature | `src/upload/discovery.ts`, `shadowactions.ts`, `shadowselection.ts`, `badgeactions.ts`, `badgeselection.ts`, `selectedsettings.ts`, `settingsreset.ts`, `scan.ts`, `journal.ts`, `settingsstore.ts`, `configstore.ts`, `prefsstore.ts`, `keystore.ts`, `rowmodel.ts`, `statemodel.ts`, `uploadundo.ts`, `actions.ts`, `uiactions.ts`, `metaactions.ts`, `metabatch.ts`, `metaaccept.ts`, `metacache.ts`, `metaselect.ts`, `exportactions.ts`, `useUpload.ts`, `runmetadata.ts`, `runexport.ts`, `exportmetadata.ts`, `exportstages.ts`, `exportvalidate.ts`, `exportcommit.ts`, `types.ts` | item-approved SVG discovery (accepted preferred version, else newest valid; export/ excluded), selected-only Shadow/badge overrides, shared batch undo and EPS counts, scan orchestration, the in-flight journal, the four stores, row assembly (record + source hash → row, exact staleness), the model + reducer, the undo bridge, the action surface, selection-level generate/regenerate/export filters, shared provider confirmation, automatic acceptance/persistence of valid newly generated metadata with sequential existing-package refresh, manual legacy/edit acceptance, both pipelines (metadata + export), accepted metadata readback for reusable SVG/JPEG/EPS outputs, and the atomic commit |
| Upload UI | `src/upload/UploadPanel.tsx`, `UploadControls.tsx`, `UploadBulkBar.tsx`, `UploadList.tsx`, `UploadRow.tsx`, `UploadMetaFields.tsx`, `UploadSettingsDialog.tsx`, `UploadSettingsGroup.tsx`, `UploadShadowSettings.tsx`, `UploadBadgeSettings.tsx`, `UploadPaintSettings.tsx`, `UploadArtboardSettings.tsx`, `settingsfield.tsx`, `UploadPreview.tsx`, shared `src/ui/exportsheet.tsx` + `ui/epshelper.tsx` (the format rows and the Inkscape helper row the builder dialog renders too) | the tab shell (reusing the Generate SVG look), controls + provider card, bulk bar, list, rows, the editable/copiable metadata fields, the settings dialog (number/toggle/artboard rows + checked-only/per-icon Shadow and badge + the shell; `settingsfield.tsx` = the props, the inherited/overridden marker and the ONE write path every row shares; `UploadPaintSettings.tsx` = the background and stroke-colour pickers: a "none of ours" swatch — transparent / artwork — plus the shared presets and a custom colour; the stroke colour's default is the black preset; `UploadArtboardSettings.tsx` = the artboard select, the custom W×H and the "Scale to N MP" row), the framed SVG preview |

Native gradient EPS owner modules and vector-only delivery gates are indexed in
[upload-eps-gradients](../upload-eps-gradients.md). Path and stroke geometry continue
to use the shared outline model; no EPS artwork rasterizer is introduced.

Endpoint policy/validation, pre-expansion application, shared settings UI and
source-faithful EPS inheritance: [stroke endpoints](../upload-stroke-endpoints.md#owners-and-tests).

Download copy/cancel/verified progress: `downloadactions.ts`; independent slots and
headers: `processprogress.ts`, `statemodel.ts`, `UploadProgressHeaders.tsx`.
Upload progress runner/reducer/header owners: [shared process progress](../process-progress.md#upload-lifecycle).

Embedded JPEG/EPS carriers, repair and independent upload test page: [stock file metadata](../upload-file-metadata.md).

Adobe saved-page regression and opt-in LIVE upload validation (local reader is not Adobe acceptance): [validation guide](../upload-adobe-validation.md).


User-defined badge settings, SVG safety/parser, shared geometry and popup owners:
[custom SVG templates](../upload-badge.md#custom-svg-templates).

Non-uniform stroke (`strokerepair.ts`/`bake.ts`), pinned-fit, overflow repair, path reading (`geom/path.ts`, `geom/soundpath.ts`) and tight viewport classification (`viewportbounds.ts`,
`geom/tightbounds.ts`, `geom/curvebounds.ts`): [repairs](../upload-auto-repair.md), [reading](../upload-path-reading.md).

`UploadSettingsGroup.tsx` shares native collapsed-by-default Badge/Size guide/Shadow
disclosures; their existing section owners retain all control logic and state.

Four-side settings/fit/fallback, UI and tests: [padding owners](../upload-padding.md#selectors-owners-and-tests).

Named row labels/catalog/filter/store/global undo and extracted dialog shell: [row badges](../upload-row-badges.md). UI shell: `src/upload/UploadDialogs.tsx`; does not own export-setting control logic.

[Local batch snapshot source/test owners](../upload-local-settings.md#owners).

Format selection, probes, planner and record delivery: [formats](../upload-formats.md#owners-and-tests).

Named export-default snapshots: `lib/upload/settingspresets.ts`,
`upload/settingspresetstore.ts`, `settingspresetsmodel.ts`, `UploadSettingsPresets.tsx`.
[Preset contract and tests](../upload-settings-presets.md).

Full-panel/override-map diagnostics, targeted stale projection, artifact counts,
shared selected-decoration derivation and preview deduplication:
[implemented response contract and source/test owners](../upload-response.md).
