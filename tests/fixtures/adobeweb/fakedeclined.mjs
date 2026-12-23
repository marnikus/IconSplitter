// fakedeclined.mjs — a stand-in for Adobe's tabs "Not accepted" (/uploads/rejected)
// and "In review" (/uploads/review), which are built alike.
// NOT Adobe's code: it repeats the handles and what the robot must survive. A file
// shows its reason only after a press, and LATE; until then the panel is a spinner
// (or still the file of before). The page's words are in another language, and the
// reason's number is found only in what the page's own component holds (React).
// One self-contained function: it runs in happy-dom and, serialized, in Chrome.

export function fakeDeclined(win, api) {
  const doc = win.document;
  const S = { files: [], total: 0, picked: -1, shown: null, signedOut: false };
  const tile = (f, i) => `<div class="container-inline-block"><div role="option" aria-selected="${i === S.picked}" title="Content tile" data-i="${i}">
    ${f.noThumb ? '<i class="icon-camera"></i>' : `<img alt="thumbnail" src="https://thumbs.invalid/jpg/220_F_${f.id}_x.jpg">`}</div></div>`;
  const panel = () => {
    if (S.picked < 0) return "";
    const f = S.shown;
    const form = f === null ? "" : `<div class="content-tagger__form white"><div class="content-tagger__form--content">
      <div>${f.title}</div><div><span data-t="rejection-reason-title">${f.label}</span></div><div><p>Vielen Dank 2026</p></div>Datei-ID: ${f.id}<div>Originalname: ${f.name}</div></div></div>`;
    return `<div><div class="content-tagger__spinner" data-is-hidden="${f !== null}"></div>${form}</div>`;
  };
  function draw() {
    if (S.signedOut) { doc.body.innerHTML = '<button data-t="header-signin-button">Sign in</button>'; return; }
    doc.body.innerHTML = `<ul><li data-t="sub_menu_new"></li><li data-t="sub_menu_rejected"></li></ul>
      <div data-t="content-spinner-wrapper" style="display:none"></div><div data-t="${S.elsewhere ? "upload-page" : S.root}"><div role="listbox">${S.files.map(tile).join("")}</div>${panel()}</div>`;
    for (const el of doc.querySelectorAll('[role="option"]')) el.addEventListener("click", () => { void pick(Number(el.getAttribute("data-i"))); });
    const title = doc.querySelector('[data-t="rejection-reason-title"]');
    if (title !== null && api.flags.noReact !== true) {
      const held = ({ id, name, date, cause }) => ({ content: { id: Number(id), originalName: name, creationDate: date, moderationHistory: { cause: api.flags.wordCause ? String(cause) : cause } } });
      // React keeps two copies of everything: the one reached first may still be of the file before.
      const old = api.flags.oldCopy === true && S.before ? held(S.before) : held(S.shown);
      title.__reactFiber$fake1 = { memoizedProps: {}, return: { memoizedProps: null, return: { memoizedProps: old, alternate: { memoizedProps: held(S.shown) }, return: null } } };
    }
  }
  async function pick(i) {
    const f = S.files[i];
    S.picked = i;
    if (api.flags.keepsOld !== true) S.shown = null;
    draw();
    const got = await api.reason(f.id);
    if (got === null || S.picked !== i) return; // Adobe's page: a reason that cannot be loaded leaves the spinner on
    S.before = S.last;
    S.shown = S.last = { ...f, ...got };
    draw();
  }
  return {
    async open(page, tab = "uploads/rejected") {
      win.history.pushState({}, "", `/uk/${tab}?limit=100&page=${page}`);
      const review = tab === "uploads/review";
      const got = await (review ? api.review(page) : api.declined(page));
      S.root = review ? "review_page" : "rejected_page";
      Object.assign(S, { files: got.files ?? [], total: got.total, picked: -1, shown: null, signedOut: got.signedOut === true, elsewhere: got.elsewhere === true });
      win.__react_context__ = { reduxState: { contentMeta: { contentTotal: got.total }, user: {} } };
      draw();
    },
    /** Something the test must never see: a press on a button of the page. */
    state: S,
  };
}
