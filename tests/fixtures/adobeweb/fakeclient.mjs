// fakeclient.mjs — a stand-in for Adobe's contributor page (tab "New"), for the
// tests of tools/bridge/adobeweb. It is NOT Adobe's code: it repeats the page's
// handles (data-t, roles, ids) and the behaviours the robot must survive:
//   the first tile is selected on load; "Select All" is a toggle; a file without
//   a category gets an automatic one LATE; "No" keeps a local state; a title
//   typed with several files selected overwrites them all; the two terms boxes
//   lose a tick when both are pressed in one go; Submit saves first.
// One self-contained function: it runs in happy-dom and, serialized, in Chrome.
// `api` = { load(page), save(files), submit(ids), flags } — see fakestate.mjs.
/* global setTimeout, queueMicrotask */

export function fakeAdobe(win, api) {
  const doc = win.document;
  const S = { files: [], page: 1, noLocal: false, saving: false, loading: true, dialog: null, alert: "", autoFor: null, saveAlert: false };
  const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const picked = () => S.files.filter((f) => f.selected);
  const okTitle = (t) => t.trim() !== "" && t.length <= 200;
  const ready = (f) => okTitle(f.title) && f.keywords >= 5 && f.keywords <= 49 && f.category !== null && f.releases !== null
    && f.saveError !== true && f.included !== false && f.broken !== true;
  const merged = (key) => { const v = new Set(picked().map((f) => f[key])); return v.size === 1 ? [...v][0] : null; };
  const edit = (patch) => { for (const f of picked()) { Object.assign(f, patch); f.dirty = true; f.saveError = false; } draw(); };

  function dot(f) {
    if (f.broken) return '<i class="mti-icon icon-alert"></i>';
    return `<i class="mti-icon ${ready(f) ? "green apple-text" : "red pastel-text"} icon-radio-active dot-size"></i>`;
  }
  function tile(f, i) {
    return `<div class="content-grid-elements"><div class="upload-tile"><div role="option" aria-selected="${f.selected}" title="Content tile" data-i="${i}">
      <div class="upload-tile__wrapper${f.saveError ? " error-tile" : ""}"><img alt="thumbnail" src="https://thumbs.invalid/jpg/220_F_${f.id}_x.jpg">
      ${S.saving && f.dirty ? '<div data-t="save-upload-spinner"></div>' : ""}</div></div></div><div class="upload-statusbar">${dot(f)}</div></div>`;
  }
  function categoryBox() {
    const one = picked().length === 1 ? picked()[0] : null;
    if (one !== null && S.autoFor === one.id) return '<div class="spinner"></div>';
    const options = [["10001", "Animals"], ["10432", "Graphic Resources"], ["10778", "Culture and Religion"]]
      .map(([v, n]) => `<option value="${v}">${n}</option>`).join("");
    return `<select name="category" tabindex="-1"><option value=""></option>${options}</select>`;
  }
  function panel() {
    const sel = picked();
    if (sel.length === 0) return "";
    const no = merged("releases") === "no" || S.noLocal;
    const single = sel.length === 1;
    return `<div data-t="content-side-panel"><div data-t="asset-sidebar-submission-checkbox"><input data-t="reusable-checkbox" type="checkbox"
        ${sel.every((f) => ready(f)) ? "checked" : ""}${sel.every((f) => ready(f) || f.included === false) ? "" : " disabled"}></div>
      <div data-t="content-tagger-category-wrapper">${categoryBox()}</div>
      <div data-t="content-tagger-generative-ai"><input id="content-tagger-generative-ai-checkbox" type="checkbox"${merged("ai") === true ? " checked" : ""}></div>
      <div data-field-is-valid="${sel.every((f) => f.releases !== null)}"><input type="radio" name="hasReleases" value="yes" data-t="has-release-yes">
        <input type="radio" name="hasReleases" value="no" data-t="has-release-no"${no ? " checked" : ""}></div>
      <textarea data-t="asset-title-content-tagger" maxlength="200">${esc(merged("title") ?? "")}</textarea>
      <textarea data-t="content-keywords-ui-textarea">${single ? Array.from({ length: sel[0].keywords }, (_, i) => `word${i}`).join(", ") : ""}</textarea>
      <div data-t="asset-sidebar-footer-file-ids">File ID(s): ${sel.map((f) => f.id).join(", ")}<span> - </span>Original name(s): ${(api.flags.shortNames ? sel.slice(0, 1) : sel).map((f) => esc(f.name)).join(", ")}</div></div>`;
  }
  function dialogBody() {
    const d = S.dialog;
    const close = '<a class="modal__close" role="button" data-t="image-moderation-missing-release-close" aria-label="Close"></a>';
    if (d.step === "terms") {
      return `${close}<input type="checkbox" id="tc-reviewed-guidelines"${d.boxes[0] ? " checked" : ""}><input type="checkbox" id="tc-understand-guidelines"${d.boxes[1] ? " checked" : ""}>
        <button data-t="continue-moderation-button"${d.boxes.every(Boolean) ? "" : " disabled"}>Continue</button>`;
    }
    if (d.step === "loading") return '<div class="spinner spinner--large"></div>';
    if (d.step === "captcha") {
      return '<a class="modal__close" role="button" data-t="captcha-close-button"></a><div class="modal__header">Verify you are a human</div><button data-t="send-moderation-button">Verify</button>';
    }
    const list = S.files.filter(ready);
    const on = list.filter((f) => d.on.has(f.id));
    const faces = on.filter((f) => f.face).length;
    const thumb = (f) => `<div data-t="content-moderation-review-thumbnail-wrapper"><input type="checkbox" data-t="content-moderation-review-thumbnail-checkbox" data-id="${f.id}"${d.on.has(f.id) ? " checked" : ""}>
      <img class="submission-thumbnail${f.face ? " missing-release" : ""}" src="https://thumbs.invalid/jpg/110_F_${f.id}_x.jpg"></div>`;
    return `${close}<div class="modal__header">Submit ${on.length} items</div><div class="modal__content">
      ${on.some((f) => f.looksAi && !f.ai) ? '<div data-t="image-moderation-gentech-warning-label">Caution</div>' : ""}
      ${faces > 0 ? '<div data-t="image-moderation-missing-release-label">Missing model release</div><button data-t="image-moderation-review-deselect-button">Deselect from submission</button>' : ""}
      <label><input type="checkbox" class="fake-all"${on.length === list.length ? " checked" : ""}> Select all</label>${list.map(thumb).join("")}</div>
      ${d.sending ? '<div class="strong-white-overlay"></div>' : ""}<button data-t="send-moderation-button"${api.flags.deadSubmit ? " disabled" : ""}>Submit</button>`;
  }
  function draw() {
    if (S.signedOut) { doc.body.innerHTML = '<button data-t="header-signin-button">Sign in</button>'; wire(); return; }
    const n = S.files.filter(ready).length;
    const dirty = S.files.some((f) => f.dirty);
    const all = S.files.length > 0 && S.files.every((f) => f.selected);
    doc.body.innerHTML = `<ul><li data-t="sub_menu_new"><a href="/uk/uploads">New</a></li></ul>
      <button data-t="submit-moderation-button"${n > 0 && !S.saving && S.may !== false && api.flags.canSubmit !== false ? "" : " disabled"}>Submit ${n} files</button>
      <div data-t="content-spinner-wrapper" style="display:${S.loading ? "block" : "none"}"></div>${S.alert}
      <div data-t="upload-page"><div data-t="content-upload-page"><div data-t="assets-content-grid-wrapper">
        ${S.files.length > 0 ? `<label><input type="checkbox" class="fake-select-all"${all ? " checked" : ""}>Select All</label>
        <div data-t="assets-content-grid" role="listbox">${S.files.map(tile).join("")}</div>${panel()}` : "<p>No files</p>"}
      </div></div></div><button data-t="save-work"${dirty && !S.saving ? "" : " disabled"}>Save work</button>
      ${S.saveAlert ? '<div class="alert alert--error">Some of your changes could not be saved</div>' : ""}
      ${S.dialog ? `<div class="mti-modal modal--submission" role="dialog"><div class="modal__body">${dialogBody()}</div></div>` : ""}`;
    wire();
  }
  const on = (sel, type, fn) => { for (const el of doc.querySelectorAll(sel)) el.addEventListener(type, fn); };

  function pick(index, toggle) {
    if (S.saving) return;
    if (toggle) S.files[index].selected = !S.files[index].selected;
    else S.files.forEach((f, i) => { f.selected = i === index; });
    autoCategory();
    draw();
  }
  /** One selected file without a category: Adobe suggests one, later. */
  function autoCategory() {
    const one = picked().length === 1 ? picked()[0] : null;
    if (one === null || one.category !== null || S.autoFor !== null || api.flags.autoCategoryMs === undefined) return;
    S.autoFor = one.id;
    setTimeout(() => { S.autoFor = null; one.category = "10778"; one.dirty = true; draw(); }, api.flags.autoCategoryMs);
  }
  async function save() {
    S.saving = true; S.saveAlert = false; draw();
    const failed = new Set(await api.save(S.files.filter((f) => f.dirty).map((f) => ({ ...f, selected: undefined, dirty: undefined }))));
    for (const f of S.files) { if (!f.dirty) continue; f.saveError = failed.has(f.id); f.dirty = f.saveError; if (api.flags.forgetsAi) f.ai = true; }
    S.saving = false; S.saveAlert = failed.size > 0; draw();
  }
  async function openDialog() {
    if (S.files.some((f) => f.dirty)) await save();
    S.dialog = { step: "terms", boxes: [false, false], on: new Set(), sending: false };
    draw();
  }
  async function afterTerms() {
    S.dialog.step = "loading"; draw();
    await new Promise((r) => setTimeout(r, 5));
    if (S.dialog === null) return;
    S.dialog.step = api.flags.captcha ? "captcha" : "review"; draw();
  }
  async function send() {
    const d = S.dialog;
    const ids = S.files.filter((f) => ready(f) && d.on.has(f.id)).map((f) => f.id);
    if (ids.length === 0 || d.sending) return;
    d.sending = true; draw();
    const out = await api.submit(ids);
    S.dialog = null;
    S.files = S.files.filter((f) => !out.successIds.includes(f.id));
    if (S.files.length === 0) { win.history.pushState({}, "", "/uk/uploads/review"); doc.body.innerHTML = '<ul><li data-t="sub_menu_new"></li></ul><h1>In review</h1>'; return; }
    S.alert = `<div class="alert ${out.errorIds.length === 0 ? "alert--success" : "alert--error"}" role="alert"></div>`;
    draw();
  }
  const terms = (index) => { const seen = [...S.dialog.boxes]; seen[index] = !seen[index]; queueMicrotask(() => { if (S.dialog) { S.dialog.boxes = seen; draw(); } }); };
  function wireDialog() {
    on("#tc-reviewed-guidelines", "change", () => terms(0));
    on("#tc-understand-guidelines", "change", () => terms(1));
    on('[data-t="continue-moderation-button"]', "click", () => { void afterTerms(); });
    on(".modal__close", "click", () => { S.dialog = null; draw(); });
    on('[data-t="content-moderation-review-thumbnail-checkbox"]', "change", (e) => { const id = e.target.getAttribute("data-id"); if (!S.dialog.on.delete(id)) S.dialog.on.add(id); draw(); });
    on(".fake-all", "change", (e) => { S.dialog.on = new Set(e.target.checked ? S.files.filter(ready).map((f) => f.id) : []); draw(); });
    on('[data-t="image-moderation-review-deselect-button"]', "click", () => { for (const f of S.files) if (f.face) S.dialog.on.delete(f.id); draw(); });
    on('[data-t="send-moderation-button"]', "click", () => { if (S.dialog.step === "captcha") api.flags.answeredCaptcha = true; else void send(); });
  }
  function wire() {
    const select = doc.querySelector('select[name="category"]');
    if (select !== null) select.value = merged("category") ?? ""; // as React does: the value, not an attribute
    const ai = doc.querySelector("#content-tagger-generative-ai-checkbox");
    if (ai !== null) ai.indeterminate = merged("ai") === null; // some files ticked, some not: Adobe's third state
    on('[data-t="header-signin-button"]', "click", () => { api.flags.signInPressed = true; });
    on('[role="option"]', "click", (e) => pick(Number(e.currentTarget.getAttribute("data-i")), e.ctrlKey || e.metaKey));
    on(".fake-select-all", "change", (e) => { const all = S.files.every((f) => f.selected); void e; for (const f of S.files) f.selected = !all; draw(); });
    on('select[name="category"]', "change", (e) => edit({ category: e.target.value }));
    on("#content-tagger-generative-ai-checkbox", "change", (e) => edit({ ai: e.target.checked }));
    on('[data-t="has-release-no"]', "change", () => { S.noLocal = true; edit({ releases: "no" }); });
    on('[data-t="asset-title-content-tagger"]', "input", (e) => edit({ title: e.target.value }));
    on('[data-t="save-work"]', "click", () => { void save(); });
    on('[data-t="submit-moderation-button"]', "click", () => { void openDialog(); });
    if (S.dialog) wireDialog();
  }
  win.addEventListener("beforeunload", (e) => { if (S.files.some((f) => f.dirty)) { e.preventDefault(); e.returnValue = "unsaved"; } });

  return {
    async open(page) {
      win.history.pushState({}, "", page > 1 ? `/uk/uploads?limit=100&page=${page}` : "/uk/uploads");
      Object.assign(S, { page, noLocal: false, saving: false, loading: true, dialog: null, alert: "", autoFor: null, saveAlert: false, files: [] });
      const got = await api.load(page);
      S.signedOut = got.signedOut === true;
      // Adobe's page keeps the server's first state here; it is never updated after a press.
      win.__react_context__ = { reduxState: { contentMeta: { contentTotal: got.total }, user: got.user ?? {} } };
      S.may = got.user?.canSubmitAssetsToModeration !== false;
      S.files = (got.files ?? []).map((f, i) => ({ ...f, selected: i === 0, dirty: false }));
      S.loading = false;
      autoCategory();
      draw();
    },
    /** The person solves the human check in the window. */
    answerHuman() { if (S.dialog?.step === "captcha") { S.dialog.step = "review"; draw(); } },
    state: S,
  };
}
