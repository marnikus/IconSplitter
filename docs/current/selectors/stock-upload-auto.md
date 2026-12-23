# Selectors — ⏱ Auto upload

Behavior: [Auto upload](../sor/stock-upload-auto.md) · [Adobe submit selectors](stock-upload-adobe-web.md) · [Upload selectors](stock-upload.md).

## The line (on: pinned in `stock-auto-mount`, above the tab buttons, on every tab; off: Upload tab, above the bulk bar)
- `stock-auto` (`.is-on` while on), `stock-auto-state` — On / Off; `stock-auto-line` — what comes next and what it adds; `stock-auto-clock` — the time to it; `stock-auto-last` (`.is-error`) — what happened last.
- `stock-auto-open` — Turn on… / Settings; `stock-auto-now` — does the next step now; `stock-auto-stop` — turns it off; `stock-auto-hide` — closes the pinned line after it turned itself off.

## The window
- `stock-auto-backdrop`, `stock-auto-dialog`, `stock-auto-close`.
- `stock-auto-every`, `stock-auto-below`, `stock-auto-factory` (native select, Adobe's factories only), `stock-auto-times`, `stock-auto-wait`.
- `stock-auto-forecast` — what one upload would add now; `stock-auto-why` — why it cannot be turned on; `stock-auto-factories` — opens the Factory window; `stock-auto-start` — Turn on / Save.
- `stock-adobe-category`, `stock-adobe-ai`, `stock-adobe-terms` — shared with Adobe submit (`StockAdobeAnswers.tsx`).
- The bars are `stock-upload-progress-*` (upload) and `stock-adobe-progress-*` (look and submit).

## Adobe's page
Address `/<language>/uploads/review?limit=100&page=1`, shown when `[data-t="review_page"]` is there; its size is `window.__react_context__.reduxState.contentMeta.contentTotal`, else the number of `[role="option"]` in it when that is under 100. Tab New: [Adobe submit](stock-upload-adobe-web.md).
