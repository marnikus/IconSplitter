// product.mjs — one product on Creative Market, from an empty editor to a saved draft or a
// published listing, against an abstract page (page.mjs). What cannot be filled in ends only
// this product (`StopRun` with the code "product"); nothing of it is on the site then.

import { createLook } from "../webdriver/looking.mjs";
import { waitSignedIn } from "../webdriver/session.mjs";
import { checkCancel, StopRun } from "../webdriver/waits.mjs";
import { NEW_PATH } from "./page.mjs";

/** Signed in, but the site showed another of its pages. An editor that still builds itself is no sign-in page. */
const SITE = { name: "Creative Market", elsewhere: (r) => r.onSite && r.home, arriving: (r) => r.onSite && r.path.startsWith("/account/products") };
const { look, lookCalm } = createLook("Creative Market");

const plain = (text) => String(text).trim().toLowerCase();
const same = (a, b) => plain(a) === plain(b);
const wrong = (reason) => new StopRun("product", reason);

/** Waits for `test` on the editor; the reason when it does not come true. */
async function need(page, test, ms, o, reason) {
  const seen = await look(page, (r) => r.form !== null && test(r), ms, o);
  if (seen === null) throw wrong(reason);
  return seen;
}

async function openEditor(page, o) {
  await page.open();
  await waitSignedIn(page, o, SITE);
  o.tally.done("signed-in");
  o.phase("loading");
  if (await lookCalm(page, (r) => r.form !== null && r.sale !== null && r.gallery !== null && r.form.title === "", o.loadMs, o) === null) {
    throw new StopRun("page", "Creative Market’s page for a new product did not open");
  }
  o.tally.done("opened");
}

/** The category first: the rest of the form follows it, and it can never be changed later. */
async function chooseCategory(page, { category, subcategory }, o) {
  const picks = [["category", category], ["subcategory", subcategory]];
  for (const [at, [what, name]] of picks.entries()) {
    await need(page, (r) => same(r.form[what], name) || r.form.options[at].some((option) => same(option, name)), o.stepMs, o, `Creative Market has no ${what} “${name}”`);
    checkCancel(o);
    await page.pick(at, name);
    await need(page, (r) => same(r.form[what], name), o.stepMs, o, `the ${what} “${name}” could not be chosen`);
  }
}

/** The ZIP and the first picture start at once and arrive while the form is filled in. */
async function attachFiles(page, files, o) {
  const before = await need(page, (r) => r.sale !== null && r.gallery !== null, o.stepMs, o, "the page has no field for files");
  for (const [field, paths] of [["gallery", files.previews.slice(0, 1)], ["sale", [files.sale]]]) {
    checkCancel(o);
    if (await page.attach(field, paths) !== true) throw wrong("the page has no field for files");
  }
  return { gallery: before.gallery.pictures, sale: before.sale.mark };
}

const refusal = (r) => r.gallery?.wrong || r.sale?.wrong || "";

/** Waits for `test` on the places for files, once they are still; null when it does not come true. */
async function waitForFile(page, test, ms, o) {
  const seen = await lookCalm(page, (r) => refusal(r) !== "" || test(r), ms, o);
  if (seen !== null && refusal(seen) !== "") throw wrong(`Creative Market did not take a file: ${refusal(seen)}`);
  return seen;
}

/** So many pictures can be seen, and the site works on none. */
const finished = (r, count) => r.gallery !== null && !r.gallery.busy && r.gallery.pictures >= count;

/** Keeps how the place for pictures is built, for a repair (page.mjs `outline`). */
async function keepOutline(page, when, o) { o.outline += `# ${when}\n${await page.outline() ?? ""}\n`; }

/**
 * All pictures before the tags (user, 2026-12-27), one by one: sent together, the smaller one arrives first and becomes
 * the one buyers see first. A picture the app does not recognize holds nothing up: after a while it goes on.
 */
async function sendPictures(page, previews, before, o) {
  o.phase("files");
  await page.show("gallery");
  for (const [k, path] of previews.entries()) {
    checkCancel(o);
    if (k > 0 && await page.attach("gallery", [path]) !== true) throw wrong("the page has no field for files");
    await waitForFile(page, (r) => finished(r, before.gallery + k + 1), o.firstMs, o);
    await keepOutline(page, `picture ${k + 1}`, o);
  }
}

/**
 * Waits for the ZIP and the pictures; answers whether every picture is there. Before Publish it is enough that the site
 * counts them all: it refuses by itself while one is not finished.
 */
async function finishFiles(page, { previews }, { before, publish: asks }, o) {
  o.phase("files");
  await page.show("gallery");
  const sold = await waitForFile(page, ({ sale }) => sale !== null && !sale.busy && sale.mark !== before.sale, o.uploadMs, o);
  if (sold === null) throw wrong("the files did not arrive at Creative Market");
  const all = before.gallery + previews.length, since = Date.now();
  const counted = (r) => asks && r.gallery !== null && r.gallery.listed >= all && Date.now() - since >= o.settleMs;
  const seen = await waitForFile(page, (r) => finished(r, all) || counted(r), o.lostMs, o);
  await keepOutline(page, "before the end", o);
  if (seen !== null) o.tally.done("files");
  return seen !== null;
}

async function writeTexts(page, product, o) {
  const count = product.paragraphs.join(" ").split(/\s+/).filter((word) => word !== "").length;
  /** An editor may count a word more or less; half a text is no text. */
  const taken = (r) => r.form.words >= count * 0.9 && r.form.words <= count * 1.1 + 1;
  await page.title(product.title);
  await page.describe(product.paragraphs);
  if (await look(page, (r) => r.form !== null && taken(r), o.pasteMs, o) === null) await page.typeDescription(product.paragraphs);
  await need(page, taken, o.stepMs, o, "the description could not be written");
  const { form: { titleNote } } = await need(page, (r) => r.form.title === product.title, o.stepMs, o, "the title could not be written");
  if (titleNote !== "") throw wrong(`Creative Market does not take the title: ${titleNote}`);
  // Without its own text the site makes one: no reason to give the product up.
  await page.openSeo();
  await page.seo(product.seo);
}

async function writeAnswers(page, product, form, o) {
  checkCancel(o);
  await page.ai(form.ai);
  const noPrice = await page.prices(product.prices) ?? [];
  if (noPrice.length > 0) throw wrong(`the page has no price field for ${noPrice.join(", ")}`);
  await need(page, (r) => r.form.ai === form.ai, o.stepMs, o, "the question about AI tools could not be answered");
  await need(page, (r) => Object.entries(product.prices).every(([name, price]) => Number(r.form.prices[name]) === price), o.stepMs, o, "the prices did not stay in their fields");
  await page.properties(form.properties);
  const values = { Dimensions: product.size, DPI: String(form.dpi) };
  const wanted = Object.entries(values).filter(([name]) => form.properties.includes(name));
  await look(page, (r) => r.form !== null && form.properties.every((name) => r.form.properties.some((on) => same(on, name))), o.pasteMs, o);
  await page.values(Object.fromEntries(wanted));
  await page.occasions(product.tags);
}

/** A few per call, so Cancel and the bar keep up. */
async function writeTags(page, tags, o) {
  o.phase("tags");
  const done = { added: [], unknown: [], left: [] };
  let learnt = { slowest: null, open: null };
  for (let i = 0; i < tags.length && done.left.length === 0; i += o.tagsAtOnce) {
    checkCancel(o);
    const got = await page.tags({ tags: tags.slice(i, i + o.tagsAtOnce), ms: o.tagMs, ...learnt });
    if (got === null || got === undefined || got.field === false) throw wrong("the page has no field for tags");
    learnt = { slowest: got.slowest, open: got.open };
    done.added.push(...got.added);
    done.unknown.push(...got.unknown);
    if (got.left.length > 0) done.left = [...got.left, ...tags.slice(i + o.tagsAtOnce)];
  }
  if (done.added.length > 0) o.tally.done("tags");
  return done;
}

/** Only on the site's own account pages: a sign-in page after a press proves nothing. */
const inside = (r) => r.onSite && (r.editor || r.home);
const says = (r, before, words) => r.notice !== before.notice && words.test(r.notice);
/** A saved product has an address of its own, and its category is fixed. */
const saved = (before) => (r) => inside(r) && (r.path !== before.path || (r.locked && !before.locked) || says(r, before, /\bsaved\b/i));
/** A note that asks for something or says no, whatever else it speaks of. */
const REFUSES = /\b(please|before|must|cannot|can[’']t|could ?n[o’']t|unable|error|failed|wrong)\b/i;
const live = (before) => (r) => inside(r) && (!r.editor || r.news || (!REFUSES.test(r.notice) && says(r, before, /\b(publish|live|submitted|review)/i)));
const against = (before) => (r) => r.editor && ((r.problems !== "" && r.problems !== before.problems) || says(r, before, REFUSES));
/** What it has against the product, in its own words. */
const wordsOf = (r) => r.problems || r.notice;

/** A pop-up that only tells that it is on sale is an answer, not a question to the person. */
const GOOD_NEWS = /\b(congratulations|congrats|(is|are) (now )?(live|published|on sale)|(has|have) been (published|submitted)|(was|successfully) (published|submitted))\b/i;
const hearing = (page) => ({
  ...page,
  async read() {
    const r = await page.read();
    return r?.dialog && GOOD_NEWS.test(r.dialog.text) ? { ...r, dialog: null, news: true } : r;
  },
});

/** The words for a product that may or may not be there. */
export const NOWHERE = "it is not known whether Creative Market kept it. Look at Products there before you send it again";

/** From the press on nobody but the site knows, until it answers: `o.pressed` tells flow.mjs, should the run end just then. */
async function pressed(press, o) {
  o.pressed = true;
  o.pressed = await press() === true;
  return o.pressed;
}

/** Presses Save draft; the address of the draft. */
async function saveDraft(page, o) {
  o.phase("saving");
  const before = await need(page, () => true, o.stepMs, o, "the page went away before the draft was saved");
  checkCancel(o);
  if (!await pressed(page.save, o)) throw wrong("“Save draft” could not be pressed");
  const isSaved = saved(before), isAgainst = against(before);
  const seen = await look(page, (r) => isSaved(r) || isAgainst(r), o.saveMs, o);
  if (seen !== null && !isSaved(seen)) throw wrong(`Creative Market did not save it: ${wordsOf(seen)}`);
  // What it complained of before the press already holds it back: then nothing was saved.
  if (seen === null && before.path === NEW_PATH && before.problems !== "") throw wrong(`Creative Market did not save it: ${before.problems}`);
  // The site may save by itself while the form is filled in: the draft has its address then already.
  if (seen === null && before.path === NEW_PATH) throw new StopRun("unknown", NOWHERE);
  o.tally.done("saved");
  return (seen ?? before).path;
}

/** The site's own word that a picture is not finished: Publish came too early (seen live, 2026-12-27). */
const working = (text) => /\bplease wait\b/i.test(text);

const SILENT = "Creative Market kept it but did not say that it is on sale: open it there and look";

/** Presses Publish. `said` = null when it is on sale, else what the site has against it; `kept` = it is there all the same. */
async function publishOnce(page, o) {
  const before = await look(page, (r) => r.form !== null && r.can.publish, o.stepMs, o);
  checkCancel(o);
  if (before === null || !await pressed(page.publish, o)) return { path: "", said: "“Publish” could not be pressed" };
  const isLive = live(before), isAgainst = against(before), since = Date.now();
  /** The same sentence as before the press: it was refused again. */
  const isWorking = (r) => r.editor && working(r.problems) && Date.now() - since >= o.againMs;
  const seen = await look(hearing(page), (r) => isLive(r) || isAgainst(r) || isWorking(r), o.saveMs, o);
  if (seen === null) {
    const now = await page.read();
    if (now === null || !inside(now) || now.path === NEW_PATH) throw new StopRun("unknown", NOWHERE);
    return { path: now.path, said: SILENT, kept: true };
  }
  if (!isLive(seen)) { o.pressed = false; return { path: "", said: wordsOf(seen) }; }
  o.tally.done("published");
  return { path: seen.path, said: null };
}

/** Presses Publish until the site no longer works on a picture; a draft saved meanwhile would lose it. */
async function publish(page, o) {
  o.phase("publishing");
  const until = Date.now() + o.pictureMs;
  for (;;) {
    const sent = await publishOnce(page, o);
    if (sent.said === null || !working(sent.said) || Date.now() >= until) return sent;
    await look(page, (r) => !working(r.problems), o.againMs, o);
  }
}

const NO_TAG = "Creative Market knows none of its keywords: add tags there by hand before you publish it";
const NO_PICTURE = "a preview picture did not arrive: add it there by hand before you publish it";

/**
 * Makes one product. Answers { state: "draft" | "published", path, note, unknownTags, leftTags }: a product the site
 * does not publish is kept as a draft, with what the site said.
 */
export async function makeProduct(page, product, want, o) {
  o.outline = "";
  await openEditor(page, o);
  o.phase("form");
  await chooseCategory(page, want.form, o);
  const before = await attachFiles(page, product.files, o);
  await writeTexts(page, product, o);
  await writeAnswers(page, product, want.form, o);
  o.tally.done("form");
  await sendPictures(page, product.files.previews, before, o);
  const tags = await writeTags(page, product.tags, o);
  const pictures = await finishFiles(page, product.files, { before, publish: want.publish }, o);
  const own = { unknownTags: tags.unknown, leftTags: tags.left };
  const missing = [...(pictures ? [] : [NO_PICTURE]), ...(tags.added.length === 0 ? [NO_TAG] : [])].join("; ");
  if (!want.publish || missing !== "") return { state: "draft", path: await saveDraft(page, o), note: missing, ...own };
  const sent = await publish(page, o);
  if (sent.said === null) return { state: "published", path: sent.path, note: "", ...own };
  if (sent.kept) return { state: "draft", path: sent.path, note: sent.said, ...own };
  return { state: "draft", path: await saveDraft(page, o), note: `Creative Market did not publish it: ${sent.said}`, ...own };
}
