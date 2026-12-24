// lookalike.mjs — the stand-in page for the vision run: it LOOKS like the page "Not
// submitted" on the user's screenshots (2026-12-23: sizes, colours, places) and answers a
// real mouse and keyboard only. It has no test ids and no roles, so nothing but a picture
// tells what is where. `server` = { flags, load, save, submit, note } as in fakeclient.mjs.
/* global setTimeout */

const CATEGORIES = [
  "Abstract", "Animals/Wildlife", "Arts", "Backgrounds/Textures", "Beauty/Fashion", "Buildings/Landmarks", "Business/Finance", "Celebrities", "Education", "Food and drink",
  "Healthcare/Medical", "Holidays", "Industrial", "Interiors", "Miscellaneous", "Nature", "Objects", "Parks/Outdoor", "People", "Religion", "Science", "Signs/Symbols",
  "Sports/Recreation", "Technology", "Transportation", "Vintage",
];
const esc = (text) => String(text).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** As on the real page, the list is as high as the window lets it be and the dark footer hangs below: the page is
 * always higher than its window, however high that is made (user, 2026-12-23: the run never ended). */
export const LOOK = `
*{box-sizing:border-box} body{margin:0;font:14px Roboto,Arial,sans-serif;color:#1b1f24;background:#fff} button{font:inherit;cursor:pointer}
.strip{height:96px;color:#0070f0;font-size:13px} .head{height:50px;border-bottom:1px solid #bbb;display:flex;align-items:center;justify-content:space-between;padding:0 60px 0 14px;font-size:22px}
.red{background:#fc3441;color:#fff;border:0;border-radius:20px;font-weight:700;font-size:13px} .head .red{width:124px;height:40px}
.side{position:absolute;left:0;top:51px;width:62px;font-size:11px;color:#555;text-align:center} .side div{margin-top:46px}
.main{margin-left:63px;border-left:1px solid #bbb} .top{display:flex;justify-content:space-between;padding:26px 2px 0 16px;height:78px;color:#666}
.top b{font-size:22px;color:#1b1f24} .top span{margin-left:16px;font-size:15px;cursor:pointer} .dark-bar{position:relative;height:80px;background:#282c38;color:#fff} .dark-bar>*{position:absolute;top:32px;font-size:14px} .dark-bar .link{left:451px;color:#4bc0de;cursor:pointer} .dark-bar i{top:16px;width:48px;height:48px;background:#fff} .dark-bar .delete{right:24px;font-size:12px;cursor:pointer}
.tabs{display:flex;height:50px;padding-left:16px;border-bottom:1px solid #ddd;font-size:13px;color:#666}
.tabs div{padding:18px 16px 0} .tabs .on{color:#000;font-weight:700;border-bottom:3px solid #000} .body{display:flex;align-items:stretch}
.left{flex:1} .list{padding:14px 16px;min-height:calc(100vh - 525px)} .bar{display:flex;align-items:center;font-size:13px;height:40px} .bar .kind{border:1px solid #999;padding:9px 12px 9px 30px;height:36px}
.pages{margin-left:auto;display:flex;align-items:center;gap:8px;color:#555} .pages button{width:40px;height:40px;border:0;background:#fafafa} .pages i{font-style:normal;border:1px solid #ccc;border-radius:3px;width:41px;height:36px;padding-top:9px;text-align:center;color:#000}
.grid{display:grid;grid-template-columns:repeat(auto-fill,294px);gap:16px;margin-top:34px} .card{position:relative;height:218px;border:1px solid #e3e3e3;border-radius:8px;cursor:pointer}
.card.on{border:2px solid #0070f0} .pic{aspect-ratio:272/158;margin:0 10px;background:#fff;overflow:hidden} .pic svg{width:100%;display:block} .young .pic svg{visibility:hidden} .card input{position:absolute;left:21px;top:21px;width:18px;height:18px;margin:0;opacity:0} .card:hover input{opacity:1}
.tick{position:absolute;left:8px;top:8px;width:42px;height:42px;border-radius:50%;background:#e0e2e4;pointer-events:none} .on .tick{background:#0070f0}
.name{margin:8px 0 0 8px;font-weight:700;font-size:15px;height:20px} .tags{margin-left:7px;font-size:11px;color:#000} .tags span{display:inline-block;padding:3px 4px;height:20px;margin-right:4px} .tags .need{background:#ffb000} .tags .ready{background:#26bd7e;color:#fff}
.panel{width:808px;height:calc(100vh - 180px);background:#f5f5f5;padding:16px 10px 0 16px;position:sticky;top:0;display:flex;flex-direction:column} .fields{overflow-y:auto;min-height:0} .foot{flex:none} .panel.empty{display:block;text-align:center;padding-top:560px;color:#222} .title{font-size:18px;font-weight:700;line-height:35px;border-bottom:1px solid #ccc;padding-bottom:14px;word-break:break-all}
.field{position:relative;border-bottom:1px solid #8e8e8e;margin-top:16px;padding-top:18px;min-height:41px} .field label{position:absolute;left:0;top:18px;font-size:15px;color:#666;pointer-events:none} .field.full label{top:0;font-size:11px}
.field textarea,.field input{border:0;background:none;width:100%;font:15px Roboto,Arial,sans-serif;outline:0;resize:none;padding:0;height:20px;display:block} .field .value{height:20px;font-size:15px} .field .arrow{position:absolute;right:6px;top:22px;border:5px solid transparent;border-top-color:#555}
.hint{display:flex;justify-content:space-between;font-size:13px;margin-top:5px} .hint i{font-style:normal;font-size:11px} .hint em{font-style:normal;color:#aaa} .chips{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0}
.chips span{border:1px solid #ccc;border-radius:3px;padding:7px 9px;font-size:13px} .chips b{font-weight:400;margin-left:9px} .sub{font-weight:700;font-size:15px;margin:12px 0} .usage{display:flex;gap:14px;margin-top:8px}
.usage button{flex:1;height:43px;border:1px solid #ccc;border-radius:4px;background:#fff;font-size:13px} .usage .on{border:2px solid #0070f0;color:#0070f0} .foot{display:flex;gap:8px;background:#fff;margin:auto -10px 0 -16px;padding:20px} .foot button{flex:1;height:40px;border-radius:20px;border:1px solid #333;background:#fff;font-size:13px;font-weight:700}
.foot .red{background:#fc3441;border:0} .foot .red:disabled{background:#ddd;color:#999} .dark{background:#0a121c;color:#fff;height:600px;padding:70px 200px}
.menu{position:fixed;max-height:calc(100% - 96px);overflow:auto;background:#fff;box-shadow:0 3px 12px #0006;padding:8px 0;z-index:5} .menu div{height:36px;padding:9px 16px;font-size:15px;cursor:pointer} .veil{position:fixed;inset:0;background:#00000080;z-index:9;display:flex;align-items:center;justify-content:center} .ask{background:#fff;border-radius:6px;padding:24px;font-size:16px} .ask button{margin:20px 10px 0 0;width:90px;height:36px}`;

/** A picture for a file: thin black lines around the middle, as the user's icons are. To a coarse look they are much alike. */
const pictureHtml = (f) => {
  const n = Number(String(f.id).slice(-4)), at = (k, most) => (n * (k * 37 + 11) + k * 53) % most;
  const lines = [1, 2, 3, 4, 5].map((k) => `<path d="M${95 + at(k, 80)} ${30 + at(k + 5, 90)}q${at(k + 9, 50) - 25} ${at(k + 3, 50) - 25} ${at(k + 7, 60) - 30} ${at(k + 2, 40) - 20}"/>`).join("");
  return `<svg viewBox="0 0 272 158" fill="none" stroke="#111" stroke-width="3"><circle cx="${125 + at(4, 20)}" cy="${70 + at(6, 16)}" r="${24 + at(8, 18)}"/>${lines}</svg>`;
};
const short = (name) => (name.length > 30 ? `${name.slice(0, 12)}...${name.slice(-12)}` : name);
/** While files are ticked, every picture has a round mark in its corner: blue on the ticked ones. */
const cardHtml = (f, on, some) => `<div class="card ${on ? "on" : ""}"><input type="checkbox" ${on ? "checked" : ""}><div class="pic">${pictureHtml(f)}</div>${some ? '<div class="tick"></div>' : ""}<div class="name">${esc(short(f.name))}</div><div class="tags">${f.attention ? '<span class="need">Needs attention</span>' : '<span class="ready">Ready to submit</span>'}<span>Illustration</span></div></div>`;
/** The bar that takes the place of the title row while files are ticked: sizes and colours of the user's screenshot (2026-12-24). */
const barHtml = (n, of) => `<div class="dark-bar"><b style="left:99px;font-weight:400">✕</b><span style="left:214px">${n} selected out of ${of}</span><span class="link">${n === of ? "Deselect" : "Select"} page</span>${Array.from({ length: Math.min(n, 14) }, (_, k) => `<i style="left:${626 + k * 59}px"></i>`).join("")}<span style="right:90px;font-size:12px">Submit</span><span class="delete">Delete</span></div>`;
const topHtml = '<div class="top"><b>Portfolio</b><p style="margin:0"><span>Select Ready to Submit</span><span class="delete">Delete</span></p></div>';
const listField = (key, label, value) => `<div class="field ${value === "" ? "" : "full"}" data-list="${key}"><label>${label}</label><div class="value">${esc(value)}</div><div class="arrow"></div></div>`;
const big = (text) => (text === "" ? "" : text[0].toUpperCase() + text.slice(1));

/** Several files: as on the page the user pasted, their labels say "Multiple …" until a value is chosen for all. */
const manyHtml = (n, category) => `<div class="strip">Deselect all</div><div class="title">Multiple items selected</div>
<div class="field"><label>Multiple descriptions</label><textarea rows="1"></textarea></div><div class="hint"><span>Minimum 5 words</span><i>0/1024</i></div>
${listField("category", category === "" ? "Multiple categories" : "Category 1", category)}${listField("second", "Multiple categories", "")}
<div class="field"><label>Keywords</label><input></div><div class="hint"><span>Minimum 7 unique keywords</span><em>-/50 Keywords</em></div><div class="sub">Some selected items have</div><div class="chips"><span>icon<b>✕</b></span><span>line<b>✕</b></span></div>
${listField("imageType", "Image type *", "Illustration")}<div style="margin-top:32px;color:#666;font-size:15px">Usage</div><div class="usage"><button class="on">✓ Commercial</button><button>Editorial</button></div>`;

const formHtml = (d) => `<div class="title">${esc(d.name)}</div>
<div class="field ${d.description === "" ? "" : "full"}"><label>Description</label><textarea rows="1">${esc(d.description)}</textarea></div><div class="hint"><span>Minimum 5 words</span><i>${d.description.length}/1024</i></div>
${listField("category", "Category 1", d.category)}${listField("second", "Category 2 (optional)", "")}
<div class="field"><label>Keywords</label><input class="words"></div><div class="hint"><span>Minimum 7 unique keywords</span><em>${d.keywords.length}/50 Keywords</em></div>
<div class="chips">${d.keywords.map((w) => `<span>${esc(w)}<b>✕</b></span>`).join("")}</div><div class="sub">Keyword suggestions</div><div class="chips">${["arrow", "business", "glass"].map((w) => `<span>${w}<b>＋</b></span>`).join("")}</div>
${listField("imageType", "Image type *", big(d.imageType))}<div style="margin-top:32px;color:#666;font-size:15px">Usage</div>
<div class="usage"><button class="yes ${d.commercial ? "on" : ""}">${d.commercial ? "✓ " : ""}Commercial</button><button class="${d.commercial ? "" : "on"}">Editorial</button></div>`;

export function lookAlike(win, server) {
  const doc = win.document, { flags } = server;
  const s = { list: { files: [], images: 0, of: 1 }, n: 1, picked: new Set(), draft: null, bulk: "", from: 0 };
  const one = (css) => doc.querySelector(css);
  const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

  const draw = () => {
    const { files, images, of } = s.list;
    const pages = `<div class="pages"><button class="back">&lt;</button><i>${s.n}</i><button class="next" ${s.n >= of ? "disabled" : ""}>&gt;</button>of ${of}</div>`;
    doc.body.innerHTML = `<style>${LOOK}</style><div class="head">stand-in contributor<button class="red">Upload</button></div><div class="side"><div>Home</div><div>Earnings</div><div>Portfolio</div><div>Insights</div></div>
<div class="main">${s.picked.size >= (flags.barFrom ?? 1) ? barHtml(s.picked.size, files.length) : topHtml}<div class="tabs"><div class="on">Not submitted (${images})</div><div>Pending (${s.list.pending ?? 0})</div><div>Recently reviewed (0)</div></div>
<div class="body"><div class="left"><div class="list"><div class="bar"><div class="kind">Images (${images})</div><div class="kind">Videos (0)</div>${pages}</div><div class="grid">${files.map((f) => cardHtml(f, s.picked.has(f.id), s.picked.size > 0)).join("")}</div></div><div class="dark">English</div></div><div class="panel"></div></div></div>`;
    one(".delete").addEventListener("click", () => { void server.note("Delete"); });
    one(".dark-bar .link")?.addEventListener("click", pickPage);
    one(".next").addEventListener("click", () => { void go(s.n + 1); });
    doc.querySelectorAll(".card").forEach((card, k) => card.addEventListener("click", (e) => { choose(files[k].id, e, k); }));
    drawPanel();
  };

  const pickPage = () => {
    const all = s.picked.size === s.list.files.length;
    void server.note(all ? "Deselect page" : "Select page");
    s.picked = new Set(all ? [] : s.list.files.map((f) => f.id));
    s.draft = null;
    draw();
  };

  /** A click chooses one file, with Shift all from the last one, with Ctrl it adds or removes one; so does the tick box. */
  const choose = (id, e, k) => {
    const more = e.target.tagName === "INPUT" || (e.ctrlKey && !flags.noCtrl);
    if (flags.noCtrl && !more) return;
    if (e.shiftKey && !flags.noShift) s.picked = new Set(s.list.files.slice(Math.min(s.from, k), Math.max(s.from, k) + 1).map((f) => f.id));
    else if (!more) s.picked = new Set([id]); else if (!s.picked.delete(id)) s.picked.add(id);
    s.from = k;
    s.bulk = "";
    s.draft = null;
    draw();
    if (s.picked.size !== 1) return;
    const file = s.list.files.find((f) => s.picked.has(f.id));
    setTimeout(() => { if (s.picked.size === 1 && s.picked.has(file.id)) { s.draft = { ...file, keywords: [...file.keywords] }; drawPanel(); } }, flags.formMs ?? 60);
  };

  const drawPanel = () => {
    const box = one(".panel"), many = s.picked.size > 1;
    box.classList.toggle("empty", !many && s.draft === null);
    if (!many && s.draft === null) { box.innerHTML = "Select an item to add details"; return; }
    const n = many ? ` (${s.picked.size})` : "";
    box.innerHTML = `<div class="fields">${many ? manyHtml(s.picked.size, s.bulk) : formHtml(s.draft)}</div><div class="foot"><button class="save">Save${n}</button><button class="red send" ${flags.deadSubmit ? "disabled" : ""}>Submit${n}</button></div>`;
    one(".send").addEventListener("click", ask);
    one(".save").addEventListener("click", () => { void save(); });
    doc.querySelectorAll("[data-list]").forEach((field) => field.addEventListener("mousedown", () => { openList(field); }));
    if (many) return;
    one(".yes").addEventListener("click", () => { s.draft.commercial = true; drawPanel(); });
    one("textarea").addEventListener("input", (e) => { s.draft.description = e.target.value; e.target.parentNode.classList.add("full"); });
    one(".words").addEventListener("input", (e) => { e.target.parentNode.classList.toggle("full", e.target.value !== ""); });
    one(".words").addEventListener("keydown", (e) => { if (e.key === "Enter") addWords(e.target.value.split(/[,;]/)); });
  };

  const addWords = (words) => {
    for (const word of words.map((w) => w.trim().toLowerCase())) if (word !== "" && !s.draft.keywords.includes(word)) s.draft.keywords.push(word);
    drawPanel();
  };

  const openList = (field) => {
    const key = field.dataset.list, box = field.getBoundingClientRect(), menu = doc.createElement("div");
    menu.className = "menu";
    menu.innerHTML = (key === "imageType" ? ["Photo", "Illustration"] : CATEGORIES).map((name) => `<div>${name}</div>`).join("");
    doc.body.append(menu);
    // It opens over its field and moves up until all of it is in the window.
    menu.style.cssText = `left:${box.left}px;width:${box.width}px;top:${Math.max(16, Math.min(box.top, win.innerHeight - 16 - menu.offsetHeight))}px`;
    menu.addEventListener("click", (e) => { if (s.picked.size > 1) { if (key === "category") s.bulk = e.target.textContent; } else if (key !== "second") s.draft[key] = key === "imageType" ? e.target.textContent.toLowerCase() : e.target.textContent; menu.remove(); drawPanel(); });
  };

  const save = async () => {
    const drafts = s.picked.size > 1 ? s.list.files.filter((f) => s.picked.has(f.id)).map((f) => ({ ...f, category: s.bulk || f.category })) : [s.draft];
    for (const draft of drafts) if (!(await server.save(draft)).ok) return;
    s.list = await server.load(s.n);
    draw();
  };
  const send = async () => { await server.submit([...s.picked]); await go(s.n); };
  const ask = () => {
    if (flags.ask === undefined) { void send(); return; }
    const veil = doc.createElement("div");
    veil.className = "veil";
    veil.innerHTML = `<div class="ask">${esc(flags.ask)}<br><button>No</button><button class="ok">Yes</button></div>`;
    doc.body.append(veil);
    veil.querySelector(".ok").addEventListener("click", () => { veil.remove(); void send(); });
  };

  const go = async (n) => {
    const got = await server.load(n);
    if (got.signedOut) { doc.body.innerHTML = '<h1>Log in</h1><p>Email</p><input><p>Password</p><input type="password">'; return; }
    Object.assign(s, { list: { files: [], images: got.images, pending: got.pending, of: got.of }, n, picked: new Set(), draft: null });
    draw(); // the frame first, the files a moment later
    await wait(flags.formMs ?? 60);
    s.list = got;
    doc.body.classList.add("young");
    setTimeout(() => { doc.body.classList.remove("young"); }, flags.pictureMs ?? 0);
    draw();
  };
  return { open: () => go(1), state: s };
}
