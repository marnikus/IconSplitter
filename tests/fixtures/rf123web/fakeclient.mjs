// fakeclient.mjs — the stand-in of 123RF's contributor site in any document (happy-dom or a
// real Chrome). It IS the pages the user pasted on 2026-12-26 (the .html files here), with
// the files of the test in them and its buttons working. `server` = { flags, words, pages, load,
// take, refresh, proceed, submit, note }; `pages` = the pasted pages by name.
/* global setTimeout */

export const PAGES = ["manage", "choose", "license", "upload", "queue", "queue_failed", "selected", "tour"];
/** What a robot must never press. */
const FORBIDDEN = ["delete-button", "ai-keyworder-btn-multiple-select", "icon-info-upload-csv", "save-draft-button", "select-existing-release-button", "select-multiple-files-button"];

export function fakeRf123(win, server) {
  const doc = win.document, { flags, pages, words } = server;
  const s = { list: { files: [], of: 1 }, n: 1, picked: new Set(), notice: "", dead: new Set(flags.deadOnce ?? []), loaded: 0 };
  /** A request the page still makes; a load of the page in the meantime cuts it off, as in a browser. */
  const request = async (ms, what, act) => {
    const at = s.loaded;
    if (ms !== undefined) await new Promise((resolve) => { setTimeout(resolve, ms); });
    if (at !== s.loaded) { server.note(`cut off: ${what}`); return null; }
    return act();
  };
  const part = (html, sel) => { const box = doc.createElement("div"); box.innerHTML = html; return box.querySelector(sel); };
  const card = part(pages.manage, "#manage-content-gallery input").parentElement.outerHTML;
  const row = part(pages.queue, "#file-name").closest("tr").outerHTML, badRow = part(pages.queue_failed, "#file-name").closest("tr").outerHTML;
  const panel = part(pages.selected, "#delete-edit-button").parentElement.outerHTML;
  const byId = (id) => doc.querySelector(`[id="${id}"]`);
  const say = (id, text) => { byId(id).textContent = String(text); };

  /** A button works from its second press on when the test says that the first one is lost. */
  const on = (id, act) => {
    for (const el of doc.querySelectorAll(`[id="${id}"]`)) el.addEventListener("click", () => { if (!s.dead.delete(id)) act(el); });
  };
  const show = (html) => {
    doc.body.innerHTML = html;
    for (const id of FORBIDDEN) on(id, () => { server.note(id); });
  };

  const manage = () => {
    show(`<div class="Toastify__toast">${s.notice}</div>${flags.banner === undefined ? "" : `<div role="alert">${flags.banner}</div>`}${pages.manage}`);
    say("draft-total-counter", s.list.draft);
    say("pending-total-counter", s.list.pending);
    const field = byId("pagination-manage-content-input");
    field.setAttribute("max", String(s.list.of));
    field.value = String(s.n);
    field.addEventListener("keydown", (e) => { if (e.key === "Enter") void open(Number(field.value)); });
    byId("manage-content-gallery").innerHTML = `<div>${s.list.files.map((f) => card.replaceAll("author261200019", f.id)).join("")}</div>`;
    for (const f of s.list.files) {
      if (!f.complete) byId(`file-${f.id}-icon-green-tick-images`).remove();
      byId(f.id).checked = s.picked.has(f.id);
      on(f.id, () => { if (!s.picked.delete(f.id)) s.picked.add(f.id); later(manage); });
    }
    on("selectAll", () => { s.picked = new Set(s.picked.size === s.list.files.length ? [] : s.list.files.map((f) => f.id)); later(manage); });
    on("upload-content-button", () => later(choose));
    if (s.picked.size > 0) edit();
    if (flags.tour === true && !s.toured) tour();
  };
  /** 123RF's tutorial lies over the page at every load until "Skip" is pressed. */
  const tour = () => {
    doc.body.insertAdjacentHTML("beforeend", pages.tour);
    for (const el of doc.querySelectorAll(".__floater button")) el.addEventListener("click", () => {
      server.note(`tutorial: ${el.dataset.action}`);
      s.toured = true;
      doc.querySelector(".__floater").remove();
    });
  };
  const later = (draw) => { setTimeout(draw, 1); };

  const edit = () => {
    byId("contributor-side-layout").insertAdjacentHTML("beforeend", panel);
    say("save-img-details-btn", words.submit.replace("#", s.picked.size));
    byId("save-img-details-btn").disabled = flags.deadSubmit === true;
    on("save-img-details-btn", () => { if (flags.ask === undefined) void send(); else ask(); });
    on("delete-button", () => { server.note("delete-button"); });
  };
  const send = async () => {
    const got = await request(flags.submitMs, "Submit", () => server.submit([...s.picked]));
    if (got === null) return;
    s.notice = got.notice;
    await open(1);
  };
  const ask = () => {
    popup(`<p>${flags.ask}</p><button data-testid="ask-no">No</button><button data-testid="ask-yes">Yes</button>`);
    doc.querySelector('[data-testid="ask-yes"]').addEventListener("click", () => { doc.querySelector(".modal").remove(); void send(); });
  };

  const popup = (html) => { doc.body.insertAdjacentHTML("beforeend", `<div class="modal fade show" role="dialog"><div class="modal-dialog" role="document"><div class="modal-content">${html}</div></div></div>`); };
  const choose = () => { popup(pages.choose); on("upload-vectors-card", () => later(license)); };
  const license = () => {
    doc.querySelector(".modal").remove();
    popup(pages.license);
    byId("licensetype-rb-commercial").checked = flags.editorial !== true;
    byId("licensetype-rb-editorial").checked = flags.editorial === true;
    on("licensetype-rb-commercial", () => { byId("licensetype-rb-commercial").checked = true; byId("licensetype-rb-editorial").checked = false; });
    on("upload-new-release-button", () => { if (byId("licensetype-rb-commercial").checked) later(upload); else server.note("Editorial"); });
  };
  const upload = () => {
    show(`<div id="contributor-side-layout">${pages.upload}</div>`);
    on("goto-ftp-upload", () => { if (flags.nothing !== "stays" || server.waiting()) void queue(); });
  };

  const queue = async () => {
    const { status, done, names, refused } = await server.take();
    show(pages.queue);
    const table = doc.querySelectorAll('[id="success-upload-table-list"]')[1], rows = (list) => list.map((name) => { const el = part(`<table>${row}</table>`, "tr"); el.querySelector("#file-name").textContent = name; return el.outerHTML; }).join("");
    table.innerHTML = `<tbody>${rows(names)}</tbody>`;
    const badRows = refused.map(({ name, why }) => { const el = part(`<table>${badRow}</table>`, "tr"); el.querySelector("#file-name").textContent = name; el.querySelector("a").textContent = why; return el.outerHTML; });
    if (refused.length > 0) table.parentElement.insertAdjacentHTML("beforeend", `<table id="failed-upload-table-list"><tbody>${badRows.join("")}</tbody></table>`);
    for (const button of doc.querySelectorAll('[id="goto-manage-content"]')) button.disabled = names.length === 0;
    say("uploading-percentage-status", status);
    say("total-uploaded-file", words.total.replace("#", names.length));
    on("textlink-refresh-ftp", () => { void Promise.resolve(server.refresh()).then(queue); });
    on("goto-manage-content", () => {
      if (flags.proceedMs === undefined) { void Promise.resolve(server.proceed()).then(() => open(1)); return; }
      void request(flags.proceedMs, "Proceed", () => server.proceed()); // the page goes on before 123RF has answered
      s.list = { files: [], draft: 0, pending: 0, of: 1 };
      manage();
    });
    if (!done && names.length > 0 && flags.queueStatus === undefined) setTimeout(() => { if (byId("upload-progress-wrapper") !== null) void queue(); }, 3);
  };

  /** Loads tab Draft: what the address does, and the page numbers. */
  async function open(n = 1) {
    const got = await server.load(n);
    s.picked = new Set();
    s.n = n;
    s.toured = false;
    if (got.signedOut) { show('<main>Stock photos</main><button type="button" id="sidebar-button-login">Log in</button>'); return; }
    if (got.home) { show("<main>Stock photos</main>"); return; }
    s.list = got;
    manage();
    s.notice = "";
  }
  return { open: () => { s.loaded += 1; return open(1); } };
}
