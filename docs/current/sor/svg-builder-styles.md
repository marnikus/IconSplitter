# SVG builder — icon styles (2026-11-23)

Parent: [SVG builder](svg-builder.md) · selectors: [templates & header](../selectors/svg-builder-presets.md) · [storage](storage/svg-builder.md) · [owners](owners/svg-builder.md).

An icon's **style** is read from its id (`lib/svgBuilder/iconstyles.ts`): the base line-stroke SVG of a row, or a style row registered in Generate SVG (`<base id>~colored_wiggle`, see [image styles](svg-styles.md)) — every approved style row is its own library icon.

## STYLES — which styles may be in sheets

- **Where**: the pinned header, right after ◈ Icons indexing — the shared checkbox dropdown (`ui/MultiSelect.tsx`, `builder-style-filter`; label and dropdown on one row there): **All styles**, **Line stroke**, then every style the library has (*Colored wiggle* …); a checked style the library no longer has stays listed so it can be unchecked. Checked styles combine; all of them = All styles.
- **What it narrows** (`useBuilderComputed` `pickable`): the library list and its count (`6 / 10` while some are hidden; the eyebrow names the styles), every pick — Reshuffle, SEED, automatic placement, grid growth, top-up, the × refill and a new artboard's start icon — and the template pictures' sample. With nothing allowed, Reshuffle refuses and says why.
- **The current sheet**: icons of a style that is no longer allowed leave it at once — their cells stay, empty, their locks go — as ONE undo step (`actions/styles.ts`). Saved artboards are never changed (an open artboard's stage is its draft: ✓ Save keeps the change). Every approved icon still names, draws and prunes as before (`assets`), so unchecking a style never removes it from a saved artboard.
- **Remembered** in the builder prefs (`styles`, validated by `parseStyleFilter`: style names only, one as itself, nothing = all); not an undo step itself.
- Explicit names still resolve against every approved icon (preset JSON, Register): naming an icon places it.

## Line masthead

- `banner.style` `"line"` (2026-11-23, `lib/svgBuilder/bannerline.ts`): no banner colour — the canvas shows through, the words lie out as on a Solid banner (its rule and hero ring mix with the canvas) — and ONE separator line on the edge facing the grid, centred on it: `lineWidth` 0.5–12 px, `lineColor`. Set in Customize ▸ Banner ▸ Masthead **Line** (the Banner colour chip is hidden) and in the quick toolbar (*Separator line*: colour, ≡ width).
- The **Line banner** layout preset (after Plain grid): bottom, Line, dark words on a cream canvas, 7 × 3 without captions.

## Colored icons — strokes and fills apart

- **Drawn with their own paints** (`lib/svgBuilder/stylepaint.ts`, `svgAsset.ts`): an icon of a registered style is never forced stroke-only. Each drawable element gets its effective fill, stroke and stroke width written on itself (resolved through its groups and `style`, SVG defaults otherwise; colours as `#RRGGBB`), so a stroke stays a stroke and a fill stays a fill. Line-stroke icons are drawn exactly as before (stroke-only, the sheet's ink and pen). Library tiles show colored icons in their own colours.
- **The sheet's colored-icon settings** (`config.icons`, part of the look — templates, overrides, preset JSON): `coloredStroke` and `coloredStrokeWidth` change only stroke paints (the width in artboard px, like the outlined pen), `coloredFill` only fill paints; `""` / `0` = every icon's own. Set in Customize ▸ Icon style ▸ **Colored icons** (`SvgBuilderColoredStyle.tsx`, shown when the library has colored icons or a setting is in use) and in the colored-icon quick toolbar ([quick edit](svg-builder-quickedit.md)); each change is one undo step, ↺ puts the icons' own paint back.
- **Banner icon**: a colored hero takes the banner's ink and Icon stroke on its strokes; its fills stay its own (or `coloredFill`).

## Style set layout (2026-11-30)

The fifth layout button, **Style set** (`builder-layout-styles`), marks the
template's grid `styleSet: true` (default 3 × 1, no banner; on an open template
only the flag and banner type change, and any other layout button clears it).
**＋ Artboard** of such a template places ONE icon in its styles, a cell each:
the base line stroke first, then its registered styles by name
(`lib/svgBuilder/styleset.ts`). The icon is drawn at random among those with
the most of the wanted styles; excluded icons are skipped. Cells with no style
left stay empty, and a grid smaller than the styles takes only what fits.
**SET STYLES** (`builder-set-styles`, a checkbox dropdown beside ＋ Artboard,
shown only for a Style set sheet) chooses which styles are used — all, one or
several; it is the remembered pref `setStyles` and changes only artboards made
afterwards. The header STYLES filter does not limit it.

A Style set sheet **stays** one icon in its styles (`actions/stylesetsheet.ts`,
test `svg_builder_style_set_sheet`): **Reshuffle** (stage, recipe, seed) draws
ANOTHER icon and shows it in its styles; a **library click** shows the clicked
icon's styles; a grid resize re-fits the same icon (more cells add its other
styles, never another icon); an empty sheet's first draw is one icon; the
artboard **×** leaves the cell empty; switching the layout on fills the sheet
from its first icon at once. Locks are cleared by these fills.

## Each style its own colours (2026-11-30)

`lib/svgBuilder/stylepaints.ts`, test `svg_builder_style_paints`. A colored
icon's stroke colour, stroke width and fill colour are kept per style in
`config.icons.styles` (`{ stroke, fill, width }`, "" / 0 = each icon's own),
so changing one style never changes another. The quick toolbar on an icon
edits that icon's style (labels name it); Customize ▸ Colored icons has a
**Style** picker (`builder-colored-style`). A style with no entry yet uses the
old shared `coloredStroke / coloredFill / coloredStrokeWidth` (configs saved
before); once edited it has its own. The banner icon keeps its ink and pen on
strokes and its style's own fill. Saved per-style values are validated on read
(style names only, hex colours, widths in range).

## Banner text stays inside the banner (2026-12-01)

`lib/svgBuilder/bannerwidth.ts` `widthFitted`, test `svg_builder_banner_width`. Wrapping breaks between words, so one long word in a narrow banner was drawn wider than the banner. Before layout (the drawing and the ▦ Guides alike) the title and the subtitle each keep the user's size or, when their widest line would not fit, get the LARGEST whole size whose widest line fits the banner's text box less a side padding (5 % of its width, at least 8 px) — never bigger than the user's size, never below the size range. The wrap is asked again at every size tried. The stored `titleSize` / `subtitleSize` are not changed: widening the banner draws the text at the user's size again. Fits are cached by their inputs.
