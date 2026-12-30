# Upload — 🏭 Factory: saved upload chains (2026-12-22)

[Upload owner](stock-upload.md) · handles: [selectors](../selectors/stock-upload-factory.md) · [router](../README.md)

User: "some several chains of upload … make user create it own sequence factory
for automatic upload … save it and repeat it next time by press one button …
editable and can save it for each stock separately … save it in database and
memory." Before it, each chain was done by hand: Badge "Not Adobe Stock" → Type
→ Styles → N random → Upload, then the next one.

A **factory** belongs to ONE stock, has a name and lines. A **line** is the
list's own filter (Type, Styles, Badge, Format present, Search) and a count:

| Line | Example |
|---|---|
| 1 | Single icons · Line stroke · 15 random |
| 2 | Single icons · Colored wiggle · 10 random |
| 3 | Sheets · Line stroke · 40 random |

## Contract

- **"Not on this stock yet" is built in**, for every line, never a setting. The
  row badge is the truth, as in the list's Badge filter (the stock's own badge
  id, or a badge of its name). So the next run takes other icons. Those that wait for a
  [second attempt](stock-upload-second-attempt.md) are drawn before the others (`LinePlan.again`).
- **Drawn from every listed package**, not from the filtered or ticked rows; the
  user's filters and ticks are not touched. Only icons that may be sent count:
  renamed for upload, accepted metadata, [every file the stock wants](stock-upload-complete-files.md)
  (Stocks preset). What is left out is said beside the line, with the reason
  (also a product [Creative Market may have already](stock-upload-creative-auto.md#never-twice-in-the-shop)).
- **Lines draw in order and never share an icon.** Fewer ready than asked: the
  line sends those and says so. A count of 0 or an empty one is refused on Save,
  never read as "everything".
- **What is shown is what is sent.** `planFactory` (`factorydraw.ts`) draws when
  the card is shown; ▶ Run hands that same plan over. The preview (per line, and
  the sum: icons, files, size, stock, formats) beside the button **is** the
  confirmation of [RULE 20](../rules/DOCS_AND_SAFETY.md#rule-20): one press, no
  second question. Opening, editing and saving send nothing.
- **The run** (`factoryrun.ts`): each line is its own upload run with its own
  record in [Upload history](stock-upload-history.md), whose note names the
  factory, the line and its filter. For the user it is one run: one start (a
  double click starts one), one bar over all lines, one Cancel — also while the
  helper is still being asked. Sign-in and helper are checked once, first.
- **Files that fail hold nothing back** (2026-12-23): the other files and lines go on, and
  the end is a warning (yellow bar, ⚠). Only a run of which nothing has arrived after 3
  refused files stops, so a refused sign-in is not tried for every line. The bar keeps the
  result of every line until it is closed.
- **Shutterstock** (2026-12-23) runs like any other stock: see [Shutterstock](stock-upload-shutterstock.md).
- **[Auto upload](stock-upload-auto.md)** starts the same run by itself (`quiet`: an open
  window stays open) and is told how it ended (`FactoryEnd`).
- **Changing one** (2026-12-23): a line is dragged by its handle (`factorylinedrag.ts`; only
  the handle, so text in the fields stays selectable) or moved with ↑ ↓; ⧉ puts the same line
  once more below it. At most 50 lines; more is refused on Save, not lost on the next read.
- **⧉ Duplicate** opens a copy for the same stock in the editor, its suggested name marked so
  the new one is just typed. Save keeps it, Back drops it. **Copy to…** copies to another
  stock at once.
- **Limit** does not apply; **Random batches** works inside each line. The run
  path is shared with ⇪ Upload (`uploadops.ts`, moved out of `panelops.ts`).

## Where factories are kept

- Browser: `iconSplitter.stockUpload.factories.v1` (`factorystore.ts`),
  validated on read: a damaged line, or factory, is left out and the rest stay.
- Library database: the same document, through `library/docsync.ts` — on Folders
  too, unlike the two history stores. Sent on every change and asked for when the
  window opens; the two copies are joined per factory (later edit wins, a removal
  is remembered). The window's last line says where they are, or why the database
  has none.
- Save, copy and Remove are steps of the one undo history (`stockFactories`,
  `factoryactions.ts`); Remove acts at once, with Undo in the window.
- A removed stock's factories stay reachable, to copy to another stock.

## Tests

`stockupload_factory.test.ts` (model, draw), `_store` (storage, join, undo),
`_run` (order, history, Cancel, double click, failures; stubbed helper), `_ui`
(window), `_panel` (the whole tab; the second press takes other icons).
