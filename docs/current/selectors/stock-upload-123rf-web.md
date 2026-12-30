# Selectors — ✔ 123RF submit

Behavior: [123RF submit](../sor/stock-upload-123rf-web.md) · Main Upload controls: [Stock Upload selectors](stock-upload.md).

## The app

- `stock-rf123-open` — **✔ 123RF submit** in the bulk bar, right after `stock-shutter-open`; with no folder open, in `stock-pick-root`.
- `stock-rf123-backdrop`, `stock-rf123-dialog`, `stock-rf123-close` — the window; it closes itself once the run has started.
- `stock-rf123-terms` — what "Proceed" agrees to; `stock-rf123-trial` — the test-run checkbox.
- `stock-rf123-why` — why Start is off; `stock-rf123-problem` — why the run did not start; `stock-rf123-start`.
- Bar, end window and warning are shared with Adobe: `stock-adobe-progress-*`, `stock-adobe-result*` (here also `-due`, and `-taken` unless FTP was left out), `stock-adobe-step-<step>`, `stock-attention*`, see [Adobe submit selectors](stock-upload-adobe-web.md).

## Second attempt

[Behavior](../sor/stock-upload-second-attempt.md). `stock-adobe-result-second` — the lines about it in the end window; `stock-second-try-<itemId>` (`.stock-second-try`) — the yellow label in the Upload list and its small preview; in a run of the history: `.stock-history-again` and the label without an id.

## 123RF's pages (`tools/bridge/rf123web/steps.mjs`)

Address `/contributor/manage-content?tab=draft`. All names are ids; class names are hashed and not used. Some ids are there twice.

- Signed in: `contributor-side-menu`, `contributor-side-layout`. Signed out, 123RF goes to its home page: `sidebar-button-login` is there exactly while nobody is signed in.
- Manage Content: `manage-content-tabs`, `draft-tab` / `pending-tab` (class with "active"), `draft-total-counter`, `pending-total-counter`, `upload-content-button`.
- Pop-up 1 `upload-content-modal`: `upload-vectors-card`. Pop-up 2 `license-type-modal`: `licensetype-rb-commercial`, Proceed = `upload-new-release-button` (Cancel = `select-existing-release-button`).
- Upload Media: `goto-ftp-upload` "Upload via FTP".
- Upload Queue: `upload-progress-wrapper`, `uploading-percentage-status` "Completed" / "Dokončeno", `textlink-refresh-ftp`, `success-upload-table-list` (twice: head and rows) with `file-name` per icon, without ending; `total-uploaded-file` "Total: 14 files" / "Celkem: 14 souborů"; Proceed = `goto-manage-content` (twice, off while nothing is ready).
  A `file-name` outside `success-upload-table-list` stands in "Upload unsuccessful"; 123RF's words are the cell of its row without an id of these (`file-type`, `number`).
- Files: `manage-content-gallery` with one checkbox per file, its id = 123RF's number; `file-<number>-icon-green-tick-images` = its data is complete; `selectAll`; `pagination-manage-content-input` (`max` = pages).
- With files ticked: `save-img-details-btn` "Submit (15) Photos". Never used: `delete-button`, `ai-keyworder-btn-multiple-select`, `icon-info-upload-csv`, `save-draft-button`.
- The tutorial: `.__floater` with `[role="alertdialog"]`; its button `button[data-action="skip"]` (the other one is `primary`).
- A question: `.modal.show`, or a dialog that is `aria-modal`, other than the two pop-ups, the tutorial and a cookie banner.
- The pages as pasted, shortened, without the account's name: `tests/fixtures/rf123web/*.html`.
