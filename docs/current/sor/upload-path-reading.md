# Upload — reading path data to its end

Detail of [automatic repairs](upload-auto-repair.md) and [geometry](upload-geometry.md).
Every reader of `d` in the exporter, the path editor and the node overlay goes through ONE
tokenizer (`lib/upload/geom/path.ts` `tokenizePath`); the sheet writer has its own scanner
(`lib/upload/svgdirectpath.ts`), which already read both forms below.

## Two forms the exporter misread until 2026-12-26

* **Arc flags without a space.** The two flags of `A` are one digit each and may touch what
  follows: `a131 131 0 01165-152` is `0, 1, 165, -152`. Read as the number `01165`, the rest of
  the path became `NaN`, the optimizer dropped it, and the SVG, JPG and EPS showed only the
  first piece of the icon — without an error. `atArcFlag` takes one digit there.
* **Drawing on after `z` without a new `M`** (`…60zv107…`). SVG starts a new open line at the
  closed one's start. `geom/expand/assemble.ts` `subpathsOf` and `geom/path.ts` `pushSeg` added
  it to the closed ring instead: the measured ink stuck out of the frame ("source paint extends
  outside its viewBox"), and **Expand strokes** drew a black blob.

Both are fixed in the reader, so every icon is covered: no repair per file, no option.

## A path that cannot be read to its end

`geom/soundpath.ts` `brokenPathReason` refuses a drawing whose path has a sign outside the
grammar (`NaN`) or a command without all its numbers. A browser stops drawing there too, so a
part of the icon is already missing. Checked in `prepare.ts` `sourceVeto`; as-is settings still
ship the approved text untouched.

## A drawing that sticks out of its frame

With the shadow on, up to **2 %** of the frame's smaller side is taken in — a line end or, since
2026-12-26, a shape (`viewrepair.ts` `repairSmallOverflow`). More is refused, and the message
names the side and the share (`outsideText`): the hidden part would show in the file.

## Measured on 8,569 real drawings (read only)

18 more export, none is refused that was exported before, 32 come out different (28 of them were
missing parts), 8,519 are byte for byte the same.

Tests: `upload_path_grammar.test.ts`, `upload_viewrepair.test.ts`.
