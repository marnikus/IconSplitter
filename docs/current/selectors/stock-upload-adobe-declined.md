# Selectors — ✕ Adobe declined

Behavior: [Adobe declined](../sor/stock-upload-adobe-declined.md) · [Adobe submit selectors](stock-upload-adobe-web.md) · [history selectors](stock-upload-history.md).

## App
- `stock-declined-open` — **✕ Adobe declined** in the bulk bar, right after `stock-adobe-open`; `stock-history-declined-open` — the same window from Upload history (stock Adobe Stock only).
- `stock-declined-backdrop`, `stock-declined-dialog`, `stock-declined-close` — the window; it closes itself once the check has started.
- `stock-declined-uploaded`, `stock-declined-count`, `stock-declined-reasons` — the numbers, in the window and in the result window.
- `stock-declined-limit` — how many images to check; `stock-declined-why` — why Start is off; `stock-declined-problem` — why it did not start; `stock-declined-start`; `stock-declined-select` — selects the declined images of the list.
- The bar is `stock-adobe-progress-*`, shared with Adobe submit.
- `stock-declined-result`, `-backdrop`, `-close` — the result window, on `document.body`; `stock-declined-missing` — names not in the history.
- `stock-declined-<itemId>` — the red label in the Upload list; in history rows it is `.stock-declined` inside `stock-history-file-…`.
- `stock-history-numbers` — uploaded, declined and reasons of the chosen stock.

## Adobe's page (`tools/bridge/adobeweb/declinedsteps.mjs`)

| What | Handle |
|---|---|
| Address | `/<language>/uploads/rejected?limit=100&page=n` |
| Tab is shown | `[data-t="rejected_page"]`; signed in `[data-t="sub_menu_new"]` |
| Images | `[data-t="rejected_page"] [role="option"]`, file ID in the picture's address |
| Reason in words | `[data-t="rejection-reason-title"]` (absent while it loads) |
| File ID, original name | the last text and the last element of `.content-tagger__form--content` |
| Reason number, date | `content.moderationHistory.cause`, `content.creationDate` of the component around the title (`__reactFiber$…`, read only) |
| Total | `window.__react_context__.reduxState.contentMeta.contentTotal` |
