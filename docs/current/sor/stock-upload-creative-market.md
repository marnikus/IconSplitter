# Upload — Creative Market: one product per icon or artboard (2026-12-26)

[Upload owner](stock-upload.md) · **[prices by number of icons, Auto upload](stock-upload-creative-auto.md)** · handles: [selectors](../selectors/stock-upload-creative-market.md) · twins: [Adobe submit](stock-upload-adobe-web.md), [123RF submit](stock-upload-123rf-web.md) · [helper](bridge-helper.md) · [router](../README.md)

User: "add market place uploading process … uploading by one work/artboard per upload (it will support several files in one
sell pack but later) … in product page add all information from metadata … based on my file artboard … then finish."

Creative Market has no file server: products are made on its page "Add Product". So it is a stock in the list like the
others (tick it, ⇪ Upload, or a factory line), and its files go through the robot of the local helper, not over FTP. The gates,
the confirmation, the badge, the history and "already there → skipped" are those of every stock.

## The run

1. For each item of the plan the app makes three files and hands them to the helper: a **ZIP** with the formats chosen for this
   stock in Stocks preset (start: JPG, SVG, EPS; ZIP alone = the package's own ZIP), and **two previews** (below). They are kept
   nowhere else; the helper deletes them at the end.
2. ONE run makes all products, one after the other, in the browser window that stays open between runs:

| On the page | Comes from |
|---|---|
| Category Icons, subcategory | the card in the stock panel (Outline at first) |
| Title | the Creative Market title, at most 36 characters (below) |
| Description, Tags | the accepted metadata; the description gets a line "Included files: … Size of the artwork: …" (the site wants 10 words) |
| Page title and description for search engines | the metadata's title and description, cut at a word to 55 and 155 characters |
| Preview Images, Product Upload | the preview as it is and the ZIP, then the one on white, both before the tags (user, 2026-12-27). Sent together, the smaller white one became the main picture. An empty box is a picture on its way; each is waited for 30 s, then it goes on |
| Prices Personal / Commercial / Extended Commercial | the card, by the number of icons |
| Properties | Layered, Dimensions (the picture's pixels, scaled down to fit 3,640 × 10,920; the description names the real size), DPI (the card), Vector |
| "Was generative AI used?" | the user's own answer in the card. It has no default, and nothing starts without it |
| Occasions | pressed only when a keyword is exactly that word |

3. **Publish** (at first; user, 2026-12-27) or **Save as draft**, as the card says. The confirmation names it, with the prices and the AI answer.

## The title: at most 36 characters

User, 2026-12-27: "ask generate metadata before uploading vs gemini so it shorter than this limit. Add one more metadata field for
Creative Market. But do not keep it in files … only in DB." The site refuses more: "Product title is too long. (47 / 36 characters)".

- A metadata title that fits is used as it is. For a longer one Gemini writes a short twin **by itself**: as soon as the confirmation
  opens (user, 2026-12-27: "do generation automatically"), a factory's when its upload starts. Words only (title and 8 keywords, no picture), up to 50 in one question, with the key and model of "SVG to upload". One that
  comes back too long is asked for once more with less room, then cut at a word.
- The confirmation shows them, and each one can be edited there; one typed while Gemini writes is kept. It asks once per opening; when
  that fails it says why, with a button to try again. An upload started before the answer waits for it. Same field: the row's Metadata.
- It is kept with the app's state in the library database (`creativetitles.ts`), never in `export.json`, XMP or a file. It belongs to
  the metadata title it was made from: when that one changes, a new one is written.
- No key, or no answer: that item is left out and says why; the others are sent.

## The two previews (`src/lib/stockupload/previewsvg.ts`)

User, 2026-12-26: "it requires 2 images, render it from SVG in new aspect ratio in middle align … a second same image but the bg is
white and icons are black … if it [is a] stroke lines sheet. If colored then colored icons are not changed but on white."

2026-12-27, with two pictures: "just add white bg on backwards" (first one) and "for stroke sheet remove also banners … keep only the icons part".

Both are 1820 × 1214 JPG, drawn from the SVG.
- **As it is**: the whole artboard, never cut, white around it.
- **On white**, a sheet of line icons: only its icons, black, in the middle, as large as they fit with 5.5 % free at the sides. Page, banner,
  cards, words and rules go, and so does the small icon that stands inside a banner. What an icon cuts out in the page's colour is white.
- **On white**, coloured: nothing is taken away, the icons keep their colours. The page (and a banner) is white, words too light for white
  turn black. Coloured = one icon has two colours (white and the page's colour do not count), or the sheet has three, or something is a
  gradient or a picture. A sheet without a banner has no words: shapes outside the icon groups are icons too (one icon in three styles).
- On white, a single line icon is black.

All 563 sheets in the user's database went through it: 514 line sheets end as black icons only, 49 are one icon in several styles and keep them.

## Tags

Tags are a list of the site; free words are not taken. The page keeps the chosen ones in its memory and sends that, so tags written
into its HTML would be shown but not sent. The quick way: the search field is filled and the match pressed inside the page, without
a keyboard, five tags per call; a tag the open list shows already is pressed without a search; the wait for an unknown one is learnt
from how fast the site answers. Singular and plural count as the same. Keywords that are no tags there are named at the end.

## Contract

- The user signs in by hand in the robot's window (30 min, warning with sound); when Cloudflare's "Verify you are human" does not let them
  pass there, `stock_login.bat` (an ordinary Chrome, same profile) does, once; the profile is the one all stocks share. No password is kept.
- A question or human check the robot does not know is left to the user; it is quoted.
- A product the site does not publish stays there as a draft, with the site's words. One without a single known tag, or with a picture
  that neither the app sees nor the site counts ("2 of 2") after 2 minutes, is only saved, and says so. While the site answers "Please wait for all images to finish",
  Publish is pressed again every few seconds, up to 5 minutes: a draft would lose the picture. A pop-up with good news after Publish is an answer, no question.
- The site's sentence against a title ("too long") ends that product before anything is saved. A complaint that stood there before Save draft
  was pressed, with no answer after it, means: not saved. The page's standing hints ("must be at least 10 words") are no complaints.
- A product that cannot be filled in is left out and named; three in a row end the run: then the page has changed.
- When nobody can tell whether a product was kept (no answer after the press, Cancel or a closed window right after it), it is "not
  known" and never tried again by itself: a second try could make it twice.
- "Draft" and "Published" count as uploaded: status and badge are written when the run ends, also after a page reload in the
  middle of it. (Upload history has no record of such a run; the end window has.)
- At most 100 products in one upload. One run on a stock's website at a time.
- The helper's log has neither titles nor file names; the app's log has counts only.

## Proven live, and not

Live on 2026-12-26/27: opening, sign-in, category, texts, tags, prices, properties, both previews and the ZIP. Save draft
works (address `/account/products/edit/<number>`). Not seen yet: what the page shows after Publish, whether it reviews a product first, its limit of tags.

## Code

App: `src/lib/stockupload/creativemarket.ts` (what a product says, checks), `src/stockupload/creativetransfer.ts` (ZIP, previews, run,
outcomes), `creativepreview.ts`, `creativetitles.ts` and `creativetitlerun.ts` (short titles; words: `src/lib/stockupload/shorttitle.ts`), `creativesettings.ts`, `creativemade.ts`, `creativewords.ts`, `StockCreativeSettings.tsx`,
`CreativeRunNote.tsx`, `CreativeTitlesNote.tsx`, `CreativeTitleField.tsx`, `StockCreativeResult.tsx`. Helper: `tools/bridge/creativeweb/` — `routes` (`/creative-web/file`, `start`,
`progress`, `cancel`, `show`, `close`), `files`, `run`, `flow` (all products), `product` (one), `page`, `steps` and `tags` (what runs
inside the page), `browser`. Tests: `creativeweb_*.test.ts` (the e2e one: real helper, hidden Chrome), `stockupload_creative*.test.ts(x)`.
