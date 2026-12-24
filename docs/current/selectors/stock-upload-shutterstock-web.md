# Selectors — ✔ Shutterstock submit

Behavior: [Shutterstock submit](../sor/stock-upload-shutterstock-web.md) · Main Upload controls: [Stock Upload selectors](stock-upload.md).

## The app

- `stock-shutter-open` — **✔ Shutterstock submit** in the bulk bar, right after `stock-declined-open`; with no folder open, in `stock-pick-root`.
- `stock-shutter-backdrop`, `stock-shutter-dialog`, `stock-shutter-close` — the window; it closes itself once the run has started.
- `stock-shutter-texts` — that no folder has to be open; in it `stock-shutter-known`, how many files of the open list could give missing texts; `stock-shutter-category` — native select, Shutterstock's English names; `stock-shutter-trial` — the test-run checkbox.
- `stock-shutter-how` — how the page is worked: radios `stock-shutter-how-code` (default) and `stock-shutter-how-vision`; kept.
- `stock-shutter-why` — why Start is off; `stock-shutter-problem` — why the run did not start; `stock-shutter-start`.
- Bar, end window and warning are shared with Adobe: `stock-adobe-progress-*`, `stock-adobe-result*`, `stock-adobe-step-<step>`, `stock-attention*`, see [Adobe submit selectors](stock-upload-adobe-web.md).

## Shutterstock's page (`tools/bridge/shutterweb/steps.mjs`)

Address `/portfolio/not_submitted/photo`. All names are `data-testid` unless said otherwise; class names are hashed and not used.

- Tab: `tab-not_submitted` (`aria-selected`), `asset-grid-not_submitted`, `media-type-photo-button` "Images (2)", `select_language` (`en`), `UserIcon` (signed in).
- Card: `asset-card` (`aria-checked`), `asset-checkbox` with its input, `card-media-<file name>`; the file's number is in the picture's address `pending_photos/<number>/`; the text "Needs attention".
- Bar while files are ticked, `#bulk-editor`: the button with the text "Select page" (no name of its own; once all are ticked it says "Deselect page", which is never pressed).
- Pages: `table-pagination`, `button[aria-label="next page"]`, `pagination-countTotal` "of 1".
- Form: `editDialogForm`; `editInfo` h3 = file name, "Multiple items selected" for several; `textarea[name="description"]`; `category1`, `imageType` — `[role="button"]` opens on mousedown, list `[role="listbox"] [role="option"]`, value in the hidden input of the same name; `keyword-input-text` input, chips `selected-keyword-<word>`; `button-commercial` (`aria-pressed`).
- `edit-dialog-save-button`, `edit-dialog-submit-button` "Submit (2)"; not used: `asset.submit-button`, `asset.delete-button`, `csv-upload`.
- A question: `.MuiDialog-root [role="dialog"]` that does not hold the form.
- By vision none of these is used: what is looked for (words, blue frame, orange label, red button, grey panel) is in `tools/bridge/shutterweb/seen.mjs`.
- The page as pasted, shortened, without names and money: `tests/fixtures/shutterweb/not-submitted.html`.
