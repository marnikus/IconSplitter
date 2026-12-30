# Selectors — Creative Market

Behavior: [Creative Market](../sor/stock-upload-creative-market.md), [the plugin](../sor/stock-upload-creative-plugin.md) · Main Upload controls: [Stock Upload selectors](stock-upload.md).

## The app

- `stock-ftp-quick-creative-market` — shows it in the stock panel; its card stands in the place of connection and sign-in:
  `stock-creative-settings` with `stock-creative-subcategory`, `-ai` (empty = not answered), `-dpi`,
  `-finish-draft`, `-finish-publish`. It is in the window ⏱ Auto upload too. `stock-open-creative` — link to the products.
- `stock-creative-by` — where products are made: `stock-creative-by-window`, `-by-plugin`. With the plugin: `stock-creative-plugin`, `data-state` =
  `looking` / `here` / `old` / `away` (the three steps, `stock-creative-plugin-copy-page`, `-copy-place`) / `none` (no helper, or an older one).
- `stock-creative-prices` — the table by number of icons: `stock-creative-personal`, `-commercial`, `-extended` (the price for all), and per row
  from N icons `stock-creative-from-<N>`, `-personal-<N>`, `-commercial-<N>`, `-extended-<N>`, `stock-creative-price-remove-<N>`;
  `stock-creative-price-add` — another row.
- `stock-creative-note` — in the confirmation: how many products, draft or on sale, prices, AI answer.
- `stock-creative-titles` — below it: `stock-creative-titles-missing` (while Gemini writes, by itself; when it could not, with
  `stock-creative-titles-write`, "✨ Write them"), `stock-creative-titles-said` (why not), and the list of titles.
- `stock-creative-title-field-<id>` — one title, in that list and in the row's Metadata: `stock-creative-title-<id>` (input),
  `stock-creative-title-count-<id>` ("17 / 36"), `stock-creative-title-write-<id>` ("✨ Gemini"), `stock-creative-title-said-<id>`.
- While the upload works its own bar shows the robot (`stock-upload-progress*`); after a reload it is `stock-adobe-progress*`, shared with
  Adobe. Warning for the person: `stock-attention*`.
- `stock-creative-result` (`data-good`), `-backdrop`, `-hint`, `-close`, `stock-creative-products` (link); one
  `stock-creative-product` per product, `data-state` = `draft` / `published` / `failed` / `unknown`.

## Its page (`tools/bridge/creativeweb/steps.mjs`, `tags.mjs`, `product.mjs`)

Address `/account/products/new`; a saved product is `/account/products/<number>/edit`. Copied from the user's page of 2026-12-26 into
`tests/fixtures/creativeweb/editor.html`, without the shop's name.

- Category and subcategory: the two `.multiselect` boxes, options `.multiselect__option`, chosen `.ui-select__single-label`.
- `input[name="productTitle"]`, and what its section says against it ("Product title is too long. (47 / 36 characters)"); description `#product-description-editor .ProseMirror`, filled by a paste, else typed.
- `#product-seo-page-title`, `#product-seo-meta-description`.
- Files: `#product-gallery-file-input-input`, `[data-testid="product-file-input"]`.
- AI: `.generative-ai-check input[type="radio"]` with the value `true` / `false`.
- Prices: `input[id^="license-price-input-"]`, found by the words of their labels.
- Properties: chips in `[data-testid="product-properties-options"]` (`aria-pressed`), values `.property-type-vari__input`.
- Tags: `section.product-tags .searchable-multiselect__input`, matches `.searchable-multiselect__item` (`--selected`).
- Ends: `[data-cypress="product-editor-save-button"]`, `[data-cypress="product-editor-publish-button"]`.
