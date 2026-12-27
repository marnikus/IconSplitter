// fakeclient.mjs — a stand-in for Creative Market's product editor: the page the user pasted
// (editor.html, without the shop's name) with the behaviour the robot relies on. Like the real
// page it keeps what is typed in a memory of its own and sends that, never what its HTML shows.
// Runs in a test's document and in a real Chrome (fakehttp.ts).

const CLEAR = { category: "", subcategory: "", title: "", text: "", ai: null, seoTitle: "", seoText: "" };

/** Seen on the page on 2026-12-27: "Product title is too long. (47 / 36 characters)"; Save draft does nothing then. */
export const TITLE_MOST = 36;

/** `api` = { note(what), tags(query), file(kind, file), save(product), publish(product) }, all but `note` answer later. */
export function fakeCreative(win, { html, flags, api }) {
  const doc = win.document;
  const q = (sel, root = doc) => root.querySelector(sel), all = (sel, root = doc) => [...root.querySelectorAll(sel)];
  const textOf = (el) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
  let mem = null;
  const tooLong = () => mem.title.length > TITLE_MOST;
  let loads = 0;

  const say = (cls, text, where = q(".product-editor-app") ?? doc.body) => {
    const el = doc.createElement("div");
    el.className = cls; el.textContent = text;
    where.append(el);
    return el;
  };

  function wireCategory() {
    all(".multiselect").forEach((box, at) => {
      q(".ui-select__single-label", box).textContent = "";
      if (at === 1) box.style.display = "none";
      all(".multiselect__element .multiselect__option", box).forEach((option) => {
        option.addEventListener("click", () => {
          const name = textOf(option);
          win.setTimeout(() => {
            q(".ui-select__single-label", box).textContent = name;
            if (at === 0) { mem.category = name; all(".multiselect")[1].style.display = ""; } else mem.subcategory = name;
          }, 2);
        });
      });
    });
  }

  function wireTexts() {
    const keep = (sel, key) => q(sel).addEventListener("input", (e) => { mem[key] = e.target.value; });
    keep('input[name="productTitle"]', "title");
    const title = q('input[name="productTitle"]'), note = say("product-title__note", "", title.closest("section"));
    title.addEventListener("input", () => { note.textContent = tooLong() ? `Product title is too long. (${mem.title.length} / ${TITLE_MOST} characters)` : ""; });
    keep("#product-seo-page-title", "seoTitle");
    keep("#product-seo-meta-description", "seoText");
    const editor = q("#product-description-editor .ProseMirror");
    editor.addEventListener("paste", (e) => {
      e.preventDefault();
      if (flags.noPaste === true) return;
      editor.innerHTML = e.clipboardData.getData("text/html");
      mem.text = all("p", editor).map(textOf).join("\n");
    });
    editor.addEventListener("input", () => { mem.text = textOf(editor); });
    all('.generative-ai-check input[type="radio"]').forEach((radio) => { radio.checked = false; radio.addEventListener("change", () => { mem.ai = radio.value === "true"; }); });
    all('input[id^="license-price-input-"]').forEach((field) => field.addEventListener("input", () => { mem.prices[textOf(q(`label[for="${field.id}"]`))] = field.value; }));
  }

  function wireProperties() {
    const rows = new Map(all(".selected-property").map((row) => [textOf(q(".selected-property__title", row)), row]));
    const list = q(".product-properties__selected-properties");
    for (const [name, row] of rows) {
      row.remove();
      q(".property-type-vari__input", row)?.addEventListener("input", (e) => { mem.values[name] = e.target.value; });
    }
    all("button[aria-pressed]").filter((chip) => chip.querySelector(".ui-chip__label") !== null).forEach((chip) => {
      chip.setAttribute("aria-pressed", "false");
      const name = textOf(chip), property = chip.closest('[data-testid="product-properties-options"]') !== null;
      const held = property ? mem.properties : mem.chips;
      chip.addEventListener("click", () => {
        const on = !held.includes(name);
        if (on) held.push(name); else held.splice(held.indexOf(name), 1);
        win.setTimeout(() => {
          chip.setAttribute("aria-pressed", String(on));
          if (property && rows.has(name)) { if (on) list.append(rows.get(name)); else rows.get(name).remove(); }
        }, 2);
      });
    });
  }

  const put = (name, width, where) => { const img = doc.createElement("img"); img.src = `/picture/${encodeURIComponent(name)}`; img.style.width = width; where.append(img); return img; };

  /** An empty box without a word stands for a picture until it is there (user's picture, 2026-12-27). Alone, the first one is as wide as the place for files above it; with the second come a row of small ones and "2 of 2". */
  async function showPicture(file, zone) {
    const box = say("thumb-box", "", zone), nth = all(".thumb-box", zone).length;
    box.style.cssText = "width: 120px; height: 80px";
    const large = q(".large", zone);
    api.note("picture");
    if (nth === 2 && large !== null) { large.style.width = "542px"; put(mem.gallery[0], "120px", q(".thumb-box", zone)); }
    if (nth > 1) { q(".count", zone)?.remove(); say("count", `${nth} of ${nth}`, zone); }
    // Each box has its tools at once: small drawings, no pictures.
    for (const tool of ["Edit Alt Text", "To Start", "To End"]) say("tool", tool, box).style.cssText = "width: 24px; height: 24px; font-size: 0; background-image: url('/picture/tool.png')";
    if (flags.looksReady === true) put(file.name, "120px", box);
    mem.working += 1;
    if (flags.lostPicture === nth) return;
    await new Promise((resolve) => { win.setTimeout(resolve, flags.pictureTakes ?? 0); });
    const got = await api.file("gallery", file);
    if (got.said !== undefined) { box.textContent = got.said; return; }
    mem.gallery = [...mem.gallery, file.name];
    mem.working -= 1;
    if (flags.looksReady === true || flags.unseen === true) return;
    if (nth === 1) { box.style.display = "none"; put(file.name, "100%", zone).className = "large"; } else { q(".thumb-box", zone).style.display = ""; put(file.name, "120px", box); }
  }

  /** Words come and go while the ZIP travels, then its name stays. Of several pictures sent together the last one, the smaller one, arrives first. */
  function wireFile(sel, kind) {
    const input = q(sel), zone = input.closest("section");
    input.addEventListener("change", async () => {
      for (const file of [...input.files].reverse()) {
        if (kind === "gallery") { await showPicture(file, zone); continue; }
        const shown = say("travels", "Uploading 40%", zone), got = await api.file(kind, file);
        shown.textContent = got.said ?? file.name;
        if (got.said !== undefined) return;
        mem.sale = file.name;
      }
    });
  }

  function wireTags() {
    const box = q("section.product-tags"), field = q(".searchable-multiselect__input", box), menu = q(".searchable-multiselect__menu", box);
    const chosen = say("product-tags__chosen", "", box);
    let asked = 0;
    const show = (names) => {
      menu.innerHTML = names.length === 0 ? '<div class="searchable-multiselect__empty"> No results. </div>' : "";
      for (const name of names) {
        const item = doc.createElement("button");
        item.type = "button";
        item.className = `searchable-multiselect__item${mem.tags.includes(name) ? " searchable-multiselect__item--selected" : ""}`;
        item.innerHTML = `<span class="searchable-multiselect__item-left"><span>${name}</span></span>`;
        item.addEventListener("click", () => {
          if (mem.tags.includes(name) || mem.tags.length >= (flags.maxTags ?? 100)) return;
          mem.tags.push(name);
          win.setTimeout(() => { const chip = doc.createElement("span"); chip.textContent = name; chosen.append(chip); }, 2);
        });
        menu.append(item);
      }
    };
    const search = async () => {
      const mine = ++asked;
      show([]);
      const names = await api.tags(field.value);
      if (mine === asked) show(names);
    };
    field.addEventListener("focus", () => { menu.style.display = ""; if (flags.listsAll === true) void search(); });
    field.addEventListener("input", () => { api.note("search"); void search(); });
  }

  const product = () => JSON.parse(JSON.stringify(mem));

  async function ask() {
    if (flags.ask === undefined) return;
    const dialog = say("ask", "");
    dialog.setAttribute("role", "dialog");
    dialog.innerHTML = `<h2>${flags.ask}</h2><button data-testid="ask-yes">Yes</button>`;
    await new Promise((resolve) => { q("button", dialog).addEventListener("click", resolve); });
    dialog.remove();
  }

  /** Seen live, 2026-12-27: the whole part of the form gets the mark, with one more sentence at its end. */
  function unfinished() {
    const zone = q("#product-gallery-file-input-input").closest("section");
    q(".wait-note", zone)?.remove();
    zone.classList.toggle("product-editor-content__section--error", mem.working > 0);
    if (mem.working > 0) { api.note("too early"); say("wait-note", "Please wait for all images to finish uploading.", zone); }
    return mem.working > 0;
  }

  function wireEnds() {
    q('[data-cypress="product-editor-save-button"]').addEventListener("click", async () => {
      if (tooLong()) return;
      const got = await api.save(product());
      if (got.said !== undefined) { say("form-error", got.said); return; }
      if (flags.silent === true) return;
      win.history.replaceState({}, "", `/account/products/edit/${got.id}`);
      say("toast", "Draft saved");
    });
    q('[data-cypress="product-editor-publish-button"]').addEventListener("click", async () => {
      if (unfinished()) return;
      await ask();
      const got = await api.publish(product());
      if (got.said !== undefined) { say(flags.saysInToast === true ? "toast" : "form-error", got.said); return; }
      if (flags.news !== undefined) { say("news", flags.news).setAttribute("role", "dialog"); return; }
      if (flags.staysOpen === true) { win.history.replaceState({}, "", "/account/products/edit/2001"); return; }
      if (flags.silent === true) return;
      win.history.replaceState({}, "", "/account/dashboard/products");
      doc.body.innerHTML = '<nav><a href="/account/dashboard/main">Dashboard</a></nav><h1>Products</h1>';
    });
  }

  return {
    /** Loads an empty editor, or the page a guest gets. */
    open() {
      loads += 1;
      win.history.replaceState({}, "", "/account/products/new");
      if (loads <= (flags.signedOutLoads ?? 0)) { doc.body.innerHTML = '<form><input type="password"></form>'; return; }
      mem = { ...CLEAR, prices: {}, properties: [], values: {}, chips: [], tags: [], gallery: [], sale: null, working: 0 };
      doc.body.innerHTML = html;
      for (const field of all("input, textarea")) if (field.type !== "radio" && field.type !== "file") field.value = "";
      wireCategory(); wireTexts(); wireProperties(); wireTags(); wireEnds();
      wireFile("#product-gallery-file-input-input", "gallery");
      wireFile('[data-testid="product-file-input"]', "sale");
    },
  };
}
