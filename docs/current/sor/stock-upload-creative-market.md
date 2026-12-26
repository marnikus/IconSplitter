# Upload — Creative Market: one product per icon or artboard (2026-12-26)

[Upload owner](stock-upload.md) · handles: [selectors](../selectors/stock-upload-creative-market.md) · twins: [Adobe submit](stock-upload-adobe-web.md), [123RF submit](stock-upload-123rf-web.md) · [helper](bridge-helper.md) · [router](../README.md)

User: "add market place uploading process … uploading by one work/artboard per upload (it will support several files in one
sell pack but later) … in product page add all information from metadata … based on my file artboard … then finish."

Creative Market has no file server: products are made on its page "Add Product". So it is a stock in the list like the
others (tick it, ⇪ Upload, or a factory line), and its files go through the robot of the local helper, not over FTP. The gates,
the confirmation, the badge, the history and "already there → skipped" are those of every stock.

## The run

1. For each item of the plan the app makes three files and hands them to the helper: a **ZIP** with the formats chosen for this
   stock in Stocks preset (start: JPG, SVG, EPS; ZIP alone = the package's own ZIP), and **two previews** (below). They are kept
   nowhere else; the helper deletes them when the run is over.
2. ONE run makes all products, one after the other, in the browser window that stays open between runs:

| On the page | Comes from |
|---|---|
| Category Icons, subcategory | the card in the stock panel (Outline at first) |
| Title, Description, Tags | the accepted metadata; the description gets a line "Included files: … Size of the artwork: …" (the site wants 10 words) |
| Page title and description for search engines | title and description, cut at a word to 55 and 155 characters |
| Preview Images, Product Upload | the two previews in one go, the ZIP; the run waits until all are there |
| Prices Personal / Commercial / Extended Commercial | the card (14 / 17 / 56 at first, as in the user's picture) |
| Properties | Layered, Dimensions (the picture's pixels), DPI (the card), Vector |
| "Was generative AI used?" | the user's own answer in the card. It has no default, and nothing starts without it |
| Occasions | pressed only when a keyword is exactly that word |

3. **Save as draft** (at first) or **Publish**, as the card says. The confirmation names it, with the prices and the AI answer.

## The two previews (`src/lib/stockupload/previewsvg.ts`)

User, 2026-12-26: "it requires 2 images, render it from SVG in new aspect ratio in middle align … a second same image but the bg is
white and icons are black … if it [is a] stroke lines sheet. If colored then colored icons are not changed but on white."

Both are 1820 × 1214 JPG, drawn from the SVG, the whole artboard in the middle, never cut.
- **As it is**: the page's colour goes on to the picture's edge, and so does a band that ends at the artboard's edge.
- **On white**: page, bands and cards (filled rects) are white. On a line sheet all icons, words and rules are black; what an icon
  cuts out in the page's colour stays white. On a coloured one the icons keep their colours, only words too light for white turn black.
- **Coloured** = one icon has two colours (white and the page's colour do not count), or the sheet has three, or something is a
  gradient or a picture. All 563 sheets in the user's database of that day are line sheets by this rule and end purely black and white.

## Tags

Tags are a list of the site; free words are not taken. The page keeps the chosen ones in its memory and sends that, so tags written
into its HTML would be shown but not sent. The quick way: the search field is filled and the match pressed inside the page, without
a keyboard, five tags per call; a tag the open list shows already is pressed without a search; the wait for an unknown one is learnt
from how fast the site answers. Singular and plural count as the same. Keywords that are no tags there are named at the end.

## Contract

- The user signs in by hand in the robot's window (30 min, warning with sound); the profile is the one all stocks share. No password is kept.
- A question or human check the robot does not know is left to the user; it is quoted.
- A product the site does not publish stays there as a draft, with the site's words. One without a single known tag is only saved.
- A product that cannot be filled in is left out and named; three in a row end the run: then the page has changed.
- When nobody can tell whether a product was kept (no answer after the press, Cancel or a closed window right after it), it is "not
  known" and never tried again by itself: a second try could make it twice.
- "Draft" and "Published" count as uploaded: status and badge are written when the run ends, also after a page reload in the
  middle of it. (Upload history has no record of such a run; the end window has.)
- At most 100 products in one upload. One run on a stock's website at a time.
- The helper's log has neither titles nor file names; the app's log has counts only.

## Not proven live

Built from the page's HTML as the user pasted it (2026-12-26) against a stand-in. Not known: the site's own limits (tags, title), what
its page shows after Save draft and Publish, and whether it reviews a product first.

## Code

App: `src/lib/stockupload/creativemarket.ts` (what a product says, checks), `src/stockupload/creativetransfer.ts` (ZIP, previews, run,
outcomes), `creativepreview.ts`, `creativesettings.ts`, `creativemade.ts`, `creativewords.ts`, `StockCreativeSettings.tsx`,
`CreativeRunNote.tsx`, `StockCreativeResult.tsx`. Helper: `tools/bridge/creativeweb/` — `routes` (`/creative-web/file`, `start`,
`progress`, `cancel`, `show`, `close`), `files`, `run`, `flow` (all products), `product` (one), `page`, `steps` and `tags` (what runs
inside the page), `browser`. Tests: `creativeweb_*.test.ts` (the e2e one: real helper, hidden Chrome), `stockupload_creative*.test.ts(x)`.
