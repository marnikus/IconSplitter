# Selectors — ✔ Adobe submit

Behavior: [Adobe submit](../sor/stock-upload-adobe-web.md) · Main Upload controls: [Stock Upload selectors](stock-upload.md).

## App
- `stock-adobe-open` — **✔ Adobe submit** in the bulk bar, right after `stock-factory-open`.
- `stock-adobe-backdrop`, `stock-adobe-dialog`, `stock-adobe-close` — the window; it closes itself once the run has started.
- `stock-adobe-category` — native select, values are Adobe's own; `stock-adobe-ai` with `stock-adobe-ai-yes`, `-no`, `-keep`; `stock-adobe-trial` — the test-run checkbox.
- `stock-adobe-terms` — Adobe's statements; `stock-adobe-why` — why Start is off; `stock-adobe-problem` — why the run did not start; `stock-adobe-start`.
- `stock-adobe-progress-*` — the shared bar parts (`-header`, `-title`, `-file`, `-cancel`, `-dismiss` …) in `stock-upload-progress-mount`; `-review` opens the result window.
- `stock-adobe-byhand` — files made by hand, or where to mark them; `stock-adobe-byhand-names`, `-byhand-shared` (same name as an AI file: box stays on). In the result: `stock-adobe-result-byhand`.
- `stock-adobe-result` (`data-good`), `-backdrop`, `-close` — the result window, on `document.body`; `stock-adobe-result-ready` (test run), `-sent`, `-stayed`, `-hint`, `-reasons`, `-steps`; `stock-adobe-step-<step>` with `data-state` `done`, `skipped`, `failed` or `open`.

## Adobe's page (`tools/bridge/adobeweb/steps.mjs`)
Handles only, never the words on the page: they change with the account's language.

| What | Handle |
|---|---|
| Sign-in button | `[data-t="header-signin-button"]` |
| Loading | `[data-t="content-spinner-wrapper"]` |
| Files | `[data-t="assets-content-grid"] [role="option"]`; green `i.icon-radio-active`, broken `.icon-alert`, save failed `.error-tile` |
| One file into or out of the selection | Ctrl-click on its `[role="option"]` |
| Select All | the checkbox whose nearest `data-t` is `assets-content-grid-wrapper` (a toggle, pressed only while off) |
| Right side | `[data-t="content-side-panel"]`; selected file IDs and, in the same order, their names: first and last text of `[data-t="asset-sidebar-footer-file-ids"]` |
| Category | `[data-t="content-tagger-category-wrapper"] select[name="category"]` (reacts to `change`) |
| People or property: No | `[data-t="has-release-no"]` |
| AI box | `#content-tagger-generative-ai-checkbox` (`indeterminate` = mixed) |
| Title, keywords | `[data-t="asset-title-content-tagger"]`, `[data-t="content-keywords-ui-textarea"]` |
| Save, Submit | `[data-t="save-work"]`, `[data-t="submit-moderation-button"]` |
| Total of New, may this account submit | `window.__react_context__.reduxState`: `contentMeta.contentTotal`, `user.canSubmitAssetsToModeration`, `user.submissionEligibilityDisabledReason` (as served; true only right after a load) |
| Sent | address `/uploads/review` or `.alert--success[role="alert"]` |

## Adobe's pop-ups (`dialogsteps.mjs`)
- Any: `.modal--submission[role="dialog"]`, close `.modal__close`, working `.strong-white-overlay`.
- Terms: `#tc-reviewed-guidelines`, `#tc-understand-guidelines` (one press at a time, else the first tick is lost), `[data-t="continue-moderation-button"]`.
- Human check: `[data-t="captcha-close-button"]`, `[data-t="captcha-caption-continue"]`. **Looked for first**: its Verify button has the same handle as the last Submit.
- Last: `[data-t="content-moderation-review-thumbnail-checkbox"]` per file, "Select all" is the one box without `data-t`, `[data-t="send-moderation-button"]`; warnings `[data-t="image-moderation-gentech-warning-label"]`, `[data-t="image-moderation-missing-release-label"]`.
