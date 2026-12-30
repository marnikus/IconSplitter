# Upload — Creative Market through a plugin in the user's own Chrome (2026-12-30)

[Creative Market](stock-upload-creative-market.md) · [prices, Auto upload](stock-upload-creative-auto.md) · [helper](bridge-helper.md) · handles: [selectors](../selectors/stock-upload-creative-market.md) · [router](../README.md)

User: "create also an option for Creative Market where it will do auto upload and factory and submit options via plugin in Chrome."

## The choice

The card in the stock panel (the same one is in ⏱ Auto upload) asks where products are made (`CreativeSettings.by`):

- **The app's own window** (`window`): a separate Chrome, with its own sign-in.
- **Your own Chrome** (`plugin`): a plugin makes them in the Chrome the user works with, where they are signed in.

**As long as nothing is chosen** (`null`, `creativeway.ts`) the plugin is taken as soon as it is there, and kept: by the card (the circle moves), the
confirmation, and the start of any run. Without a plugin it is the window. User, 2026-12-30, with the plugin connected: *"why it run new
chrome with new profile instead of using my chrome with plugin?"* — the window stood there as if chosen. A choice by hand is never moved.

⇪ Upload, a factory and ⏱ Auto upload all end in the same run (`creativetransfer.ts`), so all follow the choice, and so do Publish and
Save as draft. The confirmation says which window opens ([RULE 20](../rules/DOCS_AND_SAFETY.md#rule-20)).

## Putting it into Chrome, once

Chrome takes a plugin that is not from its shop only by hand. The card shows the three steps with both addresses to copy
(`chrome://extensions` → Developer mode → Load unpacked), looks every 3 s, and says "✓ connected" by itself.

- The helper writes the files itself: `~/IconSplitter/chrome-plugin` (another port: `chrome-plugin-<port>`; `CREATIVE_PLUGIN_DIR` for
  tests). They are made from the robot's own steps, so both ways fill in the page with the same code (`stepsScript`).
- Its name in Chrome is fixed by a public key in the manifest. Nobody has the private half: it was not kept.
- **It renews itself.** Every question carries the mark of its files (`build`). When the helper has others, it writes them and
  answers `renew`; the plugin then reloads from the disk. The card says "of an earlier version" for that moment.

## How it works

1. A plugin can only ask. It asks "what next?" (`POST /creative-web/plugin/ask`), and the helper holds the question up to 20 s, until
   there is a task. The next question brings the answer to the last task. Chrome's clock wakes the plugin every 30 s.
   **A line that breaks loses nothing and does nothing twice**: the plugin asks again after 0.5 s (5 times, then by its clock) and keeps its
   answer until the helper has it; it also tells the last task it got, and only one that never arrived is given again.
2. A run opens with `openPluginWindow` instead of the robot's browser. It gives the same page object (`pageOf`), so everything after
   it is the run of [Creative Market](stock-upload-creative-market.md): the same steps, waits, results, "not known" and Cancel.
3. The tasks are `open` (its own window; a new tab per product, the old one goes), `step` (one step of the robot in the page),
   `attach` (files, fetched from the helper in pieces of 3 MB), `front`, `close`.

## Contract

- It may open Creative Market and ask this helper, nothing else (`host_permissions`, `worker.js`). It works only in the tab it opened;
  the user's other tabs and windows are not read or touched. It decides nothing itself.
- Only the plugin gets tasks and files: these two routes want its own origin, else 403. A file has a word that is valid for one task.
- The user signs in and answers a human check by hand, as in the robot's window; it waits for them. No password is seen or kept.
- **Without the plugin nothing is prepared or sent**: each row says that it does not answer (`pluginRefusal`, waits up to 40 s for its clock).
- Chrome must be open. The window may be behind others, but must stay open until the end; closed by hand, it ends the run like the robot's.
  A page behind another window has slow clocks, so the steps wait by the plugin's clock, and a tag gets its full time there.
- On a very busy computer Chrome gives a plugin no turn for up to 20 s (measured). It counts as there for 25 s; a closed Chrome is known at once.
- **Cancel does not wait for a step** (`stoppable`, run.mjs): on such a computer one took half a minute. What was not begun then is not begun any more.
- Two Chromes with the plugin: the first one that asks gets the run, and keeps it to the end.
- The held question does not hold up an update of the helper, and does not stand in its log.
- Changing the way between two runs closes the window of the other way.

## Proven, and not

In a real hidden Chrome with a played shop: loading, renewing, publishing two products with 7 MB ZIPs, a draft, typing when a paste
is refused, a question, sign-in, Cancel, a closed window, work behind another tab, a minute of silence (it stays connected), and the
helper away for 3, 16 and 32 s (the plugin was back after 2, 10 and 24 s). **On the shop's own page, in the user's own Chrome:** the first product was
published 2026-12-30 20:23, from ⏱ Auto upload, in 70 s. Not yet seen there: a draft, several products in one run, Cancel.

## Code

Helper `tools/bridge/creativeweb/`: `plugin/worker.js` and `plugin/page.js` (what runs in Chrome), `pluginfiles` (the folder),
`pluginlink` (questions and tasks), `pluginpage` (the window), `pluginroutes`. App: `src/lib/stockupload/creativeplugin.ts`,
`src/stockupload/StockCreativePlace.tsx`, `creativeway.ts`. Tests: `creativeweb_plugin`, `creativeweb_plugin_e2e` (real helper, hidden Chrome),
`stockupload_creative_plugin`, one case in `bridge_update_gate`.
