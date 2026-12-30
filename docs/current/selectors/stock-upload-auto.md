# Selectors — ⏱ Auto upload

Behavior: [Auto upload](../sor/stock-upload-auto.md), [Creative Market’s](../sor/stock-upload-creative-auto.md) · [Adobe submit selectors](stock-upload-adobe-web.md) · [Shutterstock submit selectors](stock-upload-shutterstock-web.md) · [123RF submit selectors](stock-upload-123rf-web.md) · [Upload selectors](stock-upload.md).

## The lines (a stock that is on: pinned in `stock-auto-mount`, above the tab buttons, on every tab; none on: one line in the Upload tab, above the bulk bar)
- `stock-auto` (`.is-on` while on; on top one per stock, `data-stock` = `adobe-stock` / `shutterstock` / `123rf` / `creative-market`; look for the handles below inside it), `stock-auto-state` — On / Off; `stock-auto-line` — what comes next and what it adds; `stock-auto-clock` — the time to it; `stock-auto-last` (`.is-error`) — what happened last.
- `stock-auto-open` — Turn on… / Settings; `stock-auto-now` — does the next step now; `stock-auto-stop` — turns it off; `stock-auto-hide` — closes the pinned line after it turned itself off.

## The window
- `stock-auto-backdrop`, `stock-auto-dialog`, `stock-auto-close`.
- `stock-auto-stocks` — on top: `stock-auto-use-<stock>` (checkbox: on / off), `stock-auto-show-<stock>` (shows its settings, `aria-pressed`).
- `stock-auto-settings` (`data-stock`) — the settings of the shown stock; `stock-auto-settings-last` — what happened there last.
- `stock-auto-every`, `stock-auto-below`, `stock-auto-factory` (native select, this stock's factories only), `stock-auto-folder` (native select, not for Adobe: its folder or the open one; on 🗄 Database `stock-auto-from-database` is there instead), `stock-auto-times`, `stock-auto-wait`; Creative Market has no `-below` and `-wait`, but `stock-auto-icons` (the fewest icons of a sheet; empty at first).
- `stock-auto-hours` — when it may upload: `stock-auto-limited` (checkbox), `stock-auto-from-day`, `-from-time`, `-to-day`, `-to-time`, `stock-auto-daily` (`whole` / `daily`); outside these times `stock-auto-now` is disabled.
- `stock-auto-forecast` — what one upload would add now; `stock-auto-why` — why it cannot be turned on; `stock-auto-factories` — opens the Factory window; `stock-auto-start` — Turn on / Save.
- `stock-adobe-category`, `stock-adobe-ai`, `stock-adobe-terms` — shared with Adobe submit (`StockAdobeAnswers.tsx`); `stock-shutter-category`, `stock-shutter-how`, `-how-code`, `-how-vision` — shared with Shutterstock submit (`StockShutterAnswers.tsx`); `stock-auto-shutter-terms`; `stock-rf123-terms` — shared with 123RF submit (`StockRf123Terms.tsx`); `stock-creative-settings` — shared with the stock panel ([Creative Market](stock-upload-creative-market.md)), `stock-auto-creative-terms`.
- The bars are `stock-upload-progress-*` (upload) and `stock-adobe-progress-*` (look and submit).

## Adobe's page
Address `/<language>/uploads/review?limit=100&page=1`, shown when `[data-t="review_page"]` is there; its size is `window.__react_context__.reduxState.contentMeta.contentTotal`, else the number of `[role="option"]` in it when that is under 100. Tab New: [Adobe submit](stock-upload-adobe-web.md).

## Shutterstock's page
Tab Not submitted has both numbers in brackets: `[data-testid="tab-pending"]` “Pending (n)”, `[data-testid="media-type-photo-button"]` “Images (n)”.

## 123RF's page
Manage Content, tab Draft, has both numbers: `pending-total-counter`, `draft-total-counter`; see [123RF submit selectors](stock-upload-123rf-web.md).
