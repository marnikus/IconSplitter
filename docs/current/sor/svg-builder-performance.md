# SVG builder — performance budget

Parent: [SVG builder](svg-builder.md) · sibling: [artboard export speed](svg-builder-export-speed.md) · tests: `tests/svg_builder_perf.test.tsx`, `tests/svg_builder_perf_compose.test.ts`.

**Composing a sheet** (`composeSheet`) is the builder's costly step. Every template picture, every artboard row picture and the stage are full sheets.

## Fixes (2026-11-15)

1. **Sanitised icons are cached** (`lib/svgBuilder/svgAsset.ts`). Validating, parsing, id-scoping and recolouring an icon happens once per exact SVG text (keyed by icon, cell and text hash, at most 4000 entries). Each composition only re-wraps the icon in its cell transform, colour and stroke.
2. **Pictures recompose only for their own icons** (`textsubset.ts`, `useTextSubset`). The stage and each picture compose from a record of just the icon texts they draw, and it keeps its identity while those texts are unchanged. One icon loading or changing no longer recomposes every picture.
3. **Template pictures draw a stable library sample** (`templateSampleIds`, the first 64 icons). Changing, toggling or reshuffling the stage's icons never redraws all the template pictures.
4. **Pictures are composed once at start** (`pictureReady`, model `booting`). With a folder open, a picture waits for the remembered folder, the scan and its own icon texts. It is not composed empty, then half-loaded, then complete.
5. **Every drawn picture's icons are (re)loaded** (2026-11-26, `previewedArtboards` in `artboardview.ts`, test `tests/svg_builder_preview_texts.test.ts`). A folder change empties the loaded icon texts; the texts read again cover the artboard list's pictures AND the stage strip's (the edited template's artboards). One failing read counts as an unreadable icon, so it never stalls every picture.

## Measured (tests, 12 templates + 20 artboards, happy-dom)

| Gesture | Compositions before → after | Notes |
|---|---|---|
| Toggle one icon | 13 → 1 | the stage only |
| Fresh start (folder restored) | 97 → 33 | each picture once |
| Slider drag (20 steps) / typing (10 keys) | 20 / 10 (unchanged) | each now warm |
| Hover 50 moves / idle 2 s | 0 / 0 | |

The cost of one composition is about 18 % of before: 33 sheets of 40 icons take 133 ms warm against 740 ms cold.

Combined, a fresh start does roughly 7 % of its former composing work, and an icon toggle under 2 %.

The budgets in `svg_builder_perf.test.tsx` fail when a change makes an everyday gesture recompose more:
- hover: 0;
- toggle: ≤ 1;
- start: ≤ 35;
- idle: 0;
- warm/cold ratio < 0.35.

## Artboard pictures only near the visible area (2026-12-16)

User: "the time of loading of rows increased… 95 % less; tests of 3k+ assets".
Measured on 3 000 icons / 750 artboards of 4 (`tests/helpers/countfs.ts`): the
loading bars of 2026-12-15 cost nothing measurable (same times on the commit
before them); the cost was structural — listing the artboards read **all** their
icon files and composed **all** pictures, and none showed before the last file.

- A list row's picture and a stage-strip thumbnail sit in `ui/LazyPreview`
  (`LazyRow` gives the row its position): drawn for the first 20 rows and those
  within 15 rows of the visible area, kept once drawn. The global "Lazy
  previews" switch applies; without `IntersectionObserver` everything loads.
- A mounted `ArtboardPreview` **wants** its artboard (`previewdemand.ts`,
  one snapshot per burst); `previewedArtboards(model, wanted)` hands the loader
  only those artboards' icons (`useBuilderComputed.ts`).
- Result on the fixture: 16 icon files read instead of ~2 900 and 20 pictures
  composed instead of 750 when the list opens; the rest follow the scroll.

Test: `tests/svg_builder_rows_speed.test.tsx` (every row listed, first pictures
in under 3 s, at most 5 % of the icon files read, all rows draw once near).
