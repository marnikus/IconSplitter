# Selectors — Creative Market

Behavior: [Creative Market](../sor/stock-upload-creative-market.md) · Main Upload controls: [Stock Upload selectors](stock-upload.md).

## The app

- `stock-ftp-quick-creative-market` — shows it in the stock panel; its card stands in the place of connection and sign-in:
  `stock-creative-settings` with `stock-creative-subcategory`, `-ai` (empty = not answered), `-dpi`, `-personal`, `-commercial`, `-extended`,
  `-finish-draft`, `-finish-publish`. `stock-open-creative` — link to the products.
- `stock-creative-note` — in the confirmation: how many products, draft or on sale, prices, AI answer.
- While the upload works its own bar shows the robot (`stock-upload-progress*`); after a reload it is `stock-adobe-progress*`, shared with
  Adobe. Warning for the person: `stock-attention*`.
- `stock-creative-result` (`data-good`), `-backdrop`, `-hint`, `-close`, `stock-creative-products` (link); one
  `stock-creative-product` per product, `data-state` = `draft` / `published` / `failed` / `unknown`.

## Its page (`tools/bridge/creativeweb/steps.mjs`, `tags.mjs`, `product.mjs`)

Address `/account/products/new`; a saved product is `/account/products/<number>/edit`. Copied from the user's page of 2026-12-26 into
`tests/fixtures/creativeweb/editor.html`, without the shop's name.

- Category and subcategory: the two `.multiselect` boxes, options `.multiselect__option`, chosen `.ui-select__single-label`.
- `input[name="productTitle"]`; description `#product-description-editor .ProseMirror`, filled by a paste, else typed.
- `#product-seo-page-title`, `#product-seo-meta-description`.
- Files: `#product-gallery-file-input-input`, `[data-testid="product-file-input"]`.
- AI: `.generative-ai-check input[type="radio"]` with the value `true` / `false`.
- Prices: `input[id^="license-price-input-"]`, found by the words of their labels.
- Properties: chips in `[data-testid="product-properties-options"]` (`aria-pressed`), values `.property-type-vari__input`.
- Tags: `section.product-tags .searchable-multiselect__input`, matches `.searchable-multiselect__item` (`--selected`).
- Ends: `[data-cypress="product-editor-save-button"]`, `[data-cypress="product-editor-publish-button"]`.
