# Upload — Creative Market: prices by number of icons, and ⏱ Auto upload (2026-12-30)

[Creative Market](stock-upload-creative-market.md) · [through the plugin](stock-upload-creative-plugin.md) · [Auto upload of the stocks with a review](stock-upload-auto.md) · [factory](stock-upload-factory.md) · handles: [Creative Market](../selectors/stock-upload-creative-market.md), [Auto upload](../selectors/stock-upload-auto.md) · [router](../README.md)

User: "add auto upload to the Creative Market. It also ask user set the min number of icons he prefer adding to the market.
Also create setting to set up the price for each batch, so I can set for 6 icon batch a different price than for the 12 icons sheet."

## The price goes by the number of icons

- The card in the stock panel has a table: one price for all (14 / 17 / 56 at first), and under it a row for sheets "from N icons".
  A sheet gets the last row it reaches; with fewer icons, or when nobody knows its number, the first one. A single icon counts as 1.
- "+ Price for larger sheets" adds the next usual size (6, 12, 18, 24, 30, then 6 more each time) with the prices of the row before.
  Two rows never have the same number; at most 20 rows; whole dollars, 1 to 9,999. Adding, moving and removing a row are undo steps
  (`creativePrices`).
- It counts for every upload there: by hand, a factory, Auto upload. The confirmation names each price with the products it is for.
- The number is the sheet's own count from the database (`itemIconCount`, the one of the filter "Icons").
- **The price travels with the product** (`products[].prices`), not with the form. A helper of before this day finds none in the form
  and refuses the run; it never sells at a wrong price. The helper still takes the one price of an older page.

## Auto upload

A shop has no review: there is nothing to count and nothing to submit. So its circle has one step (`RunSite.direct`, `isDirect`):

| Step | What is done | Then |
|---|---|---|
| `upload`, `uploading` | the chosen factory, its lines repeated as often as asked, as ONE plan; the robot makes the products and publishes them, or saves drafts, in the same run | `upload` again in X hours (24 at first) |

- **The window asks for the fewest icons of a sheet** (`minIcons`). The field is empty at first and it cannot be turned on without it;
  1 takes single icons too. A sheet with fewer icons, or with an unknown number, is never drawn. A factory run by hand has the filter
  "Icons" of its lines instead.
- The same window has the card with the prices, the answer about AI (needed too) and Publish / Save as draft. Turning it on is the
  confirmation for all that follows ([RULE 20](../rules/DOCS_AND_SAFETY.md#rule-20)): products are made again and again at these prices,
  and Gemini gets the words of a title that is too long.
- It belongs to one folder on 📁 Folders, as Shutterstock and 123RF: the answer about AI is for that folder.
- The first upload starts when it is turned on. Its times, one step at a time for all stocks, the pinned line, one working window,
  and "asks the user" are those of [Auto upload](stock-upload-auto.md).
- No window opens at the end; the line says "5 products published". A product that was not made, or stayed a draft, is a warning.
  **None published although it was to publish, or none made, is a failure**; three in a row turn it off, so the shop does not fill
  with drafts.
- **Cancel** ends all of it, also when it is pressed in the robot's own bar.
- A robot's run that ended before its time (nobody signed in, the page changed) ends the factory's run: the next line would wait for
  nothing once more. One product that could not be made ends nothing.

## Never twice in the shop

`src/stockupload/creativeopen.ts` notes the products before the robot starts. They stay noted when nobody knows the end: the shop gave
no answer after the press, or the page was closed and the helper forgot the run. No factory and no Auto upload draws a noted one again;
the line in 🏭 Factory says "1 the shop may have already: look there". The user looks in the shop, then sends it by hand (its known end
takes it off the list) or gives the row its badge. After a reload in the middle of an upload the next one comes in X hours, not at once.

## Known limits

- Proven on stand-ins only: a whole circle in Chrome on a copy of the user's database with a played shop. Publish itself has not been
  seen working on the site yet ([proven live](stock-upload-creative-market.md#proven-live-and-not)).
- At most 100 products per line of a factory; the rest of that line is left out, with the reason.

## Code and tests

`src/lib/stockupload/creativeprices.ts` (which price; pure), `creativepriceactions.ts` (undo), `StockCreativePrices.tsx` (the table),
`creativeoutcome.ts` (what became of it, in words), `creativeopen.ts`; `automodel.ts` (`afterProducts`), `autoplan.ts` (`largeEnough`),
`factoryrun.ts` (`FactoryEnd.creative`), `StockAutoSettings.tsx` (`DirectRules`, `CreativeConsent`). Helper: `creativeweb/routes.mjs` (`pricesOf`).

`stockupload_creative_prices` (rows, table, undo, confirmation), `stockupload_auto_creative` (what follows what, which sheets),
`stockupload_auto_creative_ui` (window and line), `stockupload_creative_factory` (a factory's run: prices, Cancel, never twice),
`creativeweb_run`, `creativeweb_flow` (a price per product on the page).
