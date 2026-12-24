// fakeclient.mjs — the stand-in of Shutterstock's page "Not submitted", in any document
// (happy-dom or a real Chrome). Built after the page the user pasted on 2026-12-23: the
// same data-testid names and roles, choice lists that open on the mouse going down, a
// form that shows its file a moment later. `server` = { flags, load, save, submit, note }.
/* global setTimeout */

const CATEGORIES = ["Abstract", "Animals/Wildlife", "Business/Finance", "Objects", "Signs/Symbols", "Technology"];
const esc = (text) => String(text).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

const cardHtml = (f, picked, pictured) => `<div data-testid="asset-card" aria-checked="${picked}"><div><div data-testid="tooltip"><span data-testid="asset-checkbox"><input type="checkbox" ${picked ? "checked" : ""} aria-label="select asset ${esc(f.name)}"></span></div></div>
<div><img ${pictured ? `src="https://cdn.shutterstock.test/shutterstock/pending_photos/${f.id}/thumb.jpg"` : ""} alt="${esc(f.description)}" data-testid="card-media-${esc(f.name)}"></div>
<div>${esc(f.name.slice(0, 9))}...</div><div>${f.attention ? "<p>Needs attention</p>" : ""}<p>Illustration</p></div></div>`;

/** The bar over the list while files are ticked (user, 2026-12-24). Its "Delete" must never be pressed. */
const barHtml = (n, of) => `<div id="bulk-editor"><button type="button" aria-label="Deselect all"></button><p>${n} selected out of ${of}</p><button type="button" data-testid="button"><p>${n === of ? "Deselect" : "Select"} page</p></button><ul><li><button type="button" data-testid="asset.submit-button"><p>Submit</p></button></li><li><button type="button" data-testid="asset.delete-button"><p>Delete</p></button></li></ul></div>`;

const pagesHtml = (n, of) => `<div data-testid="table-pagination"><button type="button" data-testid="button" aria-label="previous page" ${n <= 1 ? "disabled" : ""}></button><div>${n}</div><button type="button" data-testid="button" aria-label="next page" ${n >= of ? "disabled" : ""}></button><span data-testid="pagination-countTotal">of ${of}</span></div>`;

const listHtml = (field, label, value) => `<div data-testid="compact-form-field"><label id="mui-component-select-${field}">${label}</label><div data-testid="${field}"><div role="button" aria-haspopup="listbox" id="mui-component-select-${field}">${esc(value)}</div><input name="${field}" aria-hidden="true" value="${esc(value)}"></div></div>`;

const chipHtml = (word) => `<div role="button" data-testid="selected-keyword-${esc(word)}" aria-label="${esc(word)}"><span>${esc(word)}</span></div>`;

const formHtml = (d, title, count) => `<form data-testid="editDialogForm"><div data-testid="editInfo"><h3>${esc(title)}</h3>
<div data-testid="description"><textarea name="description" maxlength="1024">${esc(d.description)}</textarea><textarea aria-hidden="true" readonly></textarea></div>
${listHtml("category1", "Category 1", d.category)}${listHtml("category2", "Category 2 (optional)", "")}
<div data-testid="keyword-input"><div data-testid="keyword-input-text"><input type="text" placeholder="Add keyword, separated by a comma or semicolon"></div><div data-testid="keywords-block-all">${d.keywords.map(chipHtml).join("")}</div>
<div><span data-testid="suggested-keyword-arrow">arrow</span></div></div>
${listHtml("imageType", "Image type", d.imageType)}
<div data-testid="usage-toggle"><button type="button" value="commercial" aria-pressed="${d.commercial}" data-testid="button-commercial">Commercial</button><button type="button" value="editorial" aria-pressed="${!d.commercial}" data-testid="button-editorial">Editorial</button></div></div>
<button type="button" data-testid="edit-dialog-save-button">Save${count > 1 ? ` (${count})` : ""}</button><button type="button" data-testid="edit-dialog-submit-button">Submit${count > 1 ? ` (${count})` : ""}</button></form>`;

export function fakeShutter(win, server) {
  const doc = win.document, { flags } = server;
  const s = { list: { files: [], images: 0, of: 1 }, n: 1, picked: new Set(), draft: null, bulk: "", notice: "", pictured: flags.latePictures !== true };
  const byT = (name) => doc.querySelector(`[data-testid="${name}"]`);
  const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

  const draw = () => {
    const { files, images, of } = s.list;
    doc.body.innerHTML = `<header data-testid="site_header"><div data-testid="UserIcon"></div></header><main>${s.picked.size >= (flags.barFrom ?? 2) ? barHtml(s.picked.size, files.length) : ""}<button role="tab" aria-selected="true" data-testid="tab-not_submitted">Not submitted (${images})</button><button role="tab" aria-selected="false" data-testid="tab-pending">Pending (${s.list.pending ?? 0})</button>
<div data-testid="asset-grid-not_submitted"><a><button type="button" data-testid="media-type-photo-button"><h6>Images (${images})</h6></button></a>${pagesHtml(s.n, of)}${files.map((f) => cardHtml(f, s.picked.has(f.id), s.pictured)).join("")}${pagesHtml(s.n, of)}</div>
<footer><input data-testid="select_language" value="${flags.lang ?? "en"}"></footer><aside></aside>${s.notice === "" ? "" : `<div class="MuiSnackbar-root">${esc(s.notice)}</div>`}</main>`;
    doc.querySelectorAll('[data-testid="asset-card"]').forEach((card, k) => {
      card.querySelector("input").addEventListener("click", () => { flip(files[k].id); });
    });
    doc.querySelector('#bulk-editor > [data-testid="button"]')?.addEventListener("click", pickPage);
    doc.querySelector('[data-testid="asset.delete-button"]')?.addEventListener("click", () => { server.note("Delete"); });
    doc.querySelector('button[aria-label="next page"]').addEventListener("click", () => { void go(s.n + 1); });
    drawForm();
  };

  const pickPage = () => {
    const all = s.picked.size === s.list.files.length;
    server.note(all ? "Deselect page" : "Select page");
    s.picked = new Set(all ? [] : s.list.files.map((f) => f.id));
    s.draft = null;
    draw();
  };

  const flip = (id) => {
    if (!s.picked.delete(id)) s.picked.add(id);
    s.pictured ||= s.picked.size > 1;
    s.draft = null;
    s.bulk = "";
    const only = s.picked.size === 1 ? s.list.files.find((f) => s.picked.has(f.id)) : undefined;
    if (only !== undefined) setTimeout(() => { if (s.picked.size === 1 && s.picked.has(only.id)) { s.draft = { ...only, keywords: [...only.keywords] }; drawForm(); } }, flags.formMs ?? 2);
    draw();
  };

  const drawForm = () => {
    const box = doc.querySelector("aside");
    if (box === null) return;
    const many = s.picked.size > 1;
    if (!many && s.draft === null) { box.innerHTML = ""; return; }
    const d = many ? { description: "", keywords: [], category: s.bulk, imageType: "illustration", commercial: true } : s.draft;
    box.innerHTML = formHtml(d, many ? "Multiple items selected" : d.name, s.picked.size);
    byT("edit-dialog-save-button").addEventListener("click", () => { void save(); });
    byT("edit-dialog-submit-button").disabled = flags.deadSubmit === true;
    byT("edit-dialog-submit-button").addEventListener("click", ask);
    byT("category1").querySelector('[role="button"]').addEventListener("mousedown", () => openList("category1"));
    if (many) return;
    box.querySelector("textarea").addEventListener("input", (e) => { s.draft.description = e.target.value; });
    byT("button-commercial").addEventListener("click", () => { s.draft.commercial = true; drawForm(); });
    byT("imageType").querySelector('[role="button"]').addEventListener("mousedown", () => openList("imageType"));
    bindWords(byT("keyword-input-text").querySelector("input"));
  };

  const addWords = (words) => {
    for (const word of words.map((w) => w.trim().toLowerCase())) {
      if (word !== "" && !s.draft.keywords.includes(word) && s.draft.keywords.length < 50 && !(flags.badWords ?? []).includes(word)) s.draft.keywords.push(word);
    }
    drawForm();
  };

  const bindWords = (input) => {
    const how = flags.keywords ?? "enter";
    input.addEventListener("input", () => {
      if (how !== "change" || !/[,;]/.test(input.value)) return;
      const parts = input.value.split(/[,;]/), last = parts.pop();
      addWords(parts);
      byT("keyword-input-text").querySelector("input").value = last.trim();
    });
    input.addEventListener(how === "keypress" ? "keypress" : "keydown", (e) => {
      if ((how === "keypress" ? e.keyCode !== 13 : e.key !== "Enter") || how === "never") return;
      if (how === "single" && /[,;]/.test(input.value)) { input.value = ""; return; }
      addWords(input.value.split(/[,;]/));
    });
  };

  const openList = (field) => {
    if (flags.deadList) return;
    const layer = doc.createElement("div");
    layer.innerHTML = `<ul role="listbox">${(field === "imageType" ? ["Photo", "Illustration"] : CATEGORIES).map((name) => `<li role="option" data-value="${name}">${name}</li>`).join("")}</ul>`;
    doc.body.append(layer);
    layer.querySelector("ul").addEventListener("keydown", (e) => { if (e.key === "Escape") layer.remove(); });
    layer.querySelectorAll("li").forEach((li) => li.addEventListener("click", () => {
      if (s.picked.size > 1) s.bulk = li.textContent;
      else s.draft[field === "imageType" ? "imageType" : "category"] = field === "imageType" ? li.textContent.toLowerCase() : li.textContent;
      layer.remove();
      drawForm();
    }));
  };

  const save = async () => {
    const drafts = s.picked.size > 1 ? s.list.files.filter((f) => s.picked.has(f.id)).filter((f) => flags.savesAtOnce === undefined || f.category === "").map((f) => ({ ...f, category: s.bulk || f.category })) : [s.draft];
    for (const draft of drafts.slice(0, flags.savesAtOnce ?? drafts.length)) if (!(await server.save(draft)).ok) return;
    const fresh = (await server.load(s.n)).files ?? [];
    const now = (f) => ({ ...(fresh.find((x) => x.id === f.id) ?? f), ...(flags.lazyCards ? { attention: f.attention } : {}) });
    for (const { id } of flags.slowSave === undefined ? [] : [...s.list.files]) {
      await pause(flags.slowSave);
      s.list.files = s.list.files.map((f) => (f.id === id ? now(f) : f));
      draw();
    }
    s.list.files = s.list.files.map(now);
    draw();
  };

  const send = async () => {
    const got = await server.submit([...s.picked]);
    s.notice = got.notice;
    await go(s.n);
  };

  const ask = () => {
    if (flags.ask === undefined) { void send(); return; }
    const layer = doc.createElement("div");
    layer.className = "MuiDialog-root";
    layer.innerHTML = `<div role="dialog"><p>${esc(flags.ask)}</p><button type="button" data-testid="ask-no">No</button><button type="button" data-testid="ask-yes">Yes</button></div>`;
    doc.body.append(layer);
    byT("ask-no").addEventListener("click", () => layer.remove());
    byT("ask-yes").addEventListener("click", () => { layer.remove(); void send(); });
  };

  const go = async (n) => {
    const got = await server.load(n);
    if (got.signedOut) { doc.body.innerHTML = '<form><input name="username"><input name="password" type="password"><button>Log in</button></form>'; return; }
    if (got.home) { doc.body.innerHTML = '<header data-testid="site_header"><div data-testid="UserIcon"></div></header><h1>Dashboard</h1>'; return; }
    Object.assign(s, { list: { files: [], images: got.images, pending: got.pending, of: 1 }, n, picked: new Set(), draft: null });
    draw(); // the frame first, the files a moment later
    await pause(flags.formMs ?? 2);
    s.list = got;
    draw();
  };
  return { open: () => { s.notice = ""; return go(1); }, state: s };
}
