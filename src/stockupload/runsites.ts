// runsites.ts — what differs between the stocks whose website a robot works on: their
// names, tabs, steps, and what only the person can do there. The bar (adobewords.ts), the
// warning and the end window (adoberesult.ts) are the same for all of them.

import type { AdobeJob, AdobeLive } from "../lib/stockupload/adobewebclient";

export type YourTurn = readonly [title: string, what: string];
/** `skip` = what it means when the stock did not need the step; `only` = the kind of run that has it. */
export interface SiteStep { step: string; text: string; skip?: string; only?: "real" }
export interface RunSite {
  /** "Adobe Stock", and in a sentence "Adobe". */
  name: string; short: string;
  /** The tab with the files that are not sent yet; the one they go to. */
  tab: string; review: string;
  phases: Record<string, string>; turn: Record<string, YourTurn>; steps: readonly SiteStep[];
  /** What a test run leaves unchecked. */
  onePage: string;
  /** A question of this stock is one the app does not know: its words are shown. */
  quotes?: true;
  /** What goes there over FTP is in no tab before its submit run has taken it in: there is nothing to look for. */
  takesIn?: true;
  /** A shop without a review: its robot puts the upload on sale at once, so there is nothing to look at or to submit. */
  direct?: true;
}

export const ADOBE_SITE: RunSite = {
  name: "Adobe Stock", short: "Adobe", tab: "tab New", review: "tab In review", onePage: "one page (100 files)",
  phases: {
    opening: "Opening the browser",
    "sign-in": "Waiting for your sign-in",
    loading: "Opening tab New",
    answers: "Select all · category · people or property: No · AI box",
    titles: "Looking at the red files",
    saving: "Saving on Adobe",
    submitting: "Pressing Submit",
    terms: "Adobe’s terms",
    human: "Waiting for your answer",
    confirming: "Selecting the files to submit",
    verifying: "Checking what Adobe took",
  },
  turn: {
    "sign-in": ["Your turn: sign in at Adobe", "Sign in to Adobe Stock in the browser window that opened. The run goes on by itself."],
    human: ["Your turn: Adobe’s human check", "Adobe asks whether you are a human: answer it in the browser window. The app then selects the files and presses the last Submit by itself."],
  },
  steps: [
    { step: "signed-in", text: "Signed in to Adobe Stock" },
    { step: "opened", text: "Tab New opened" },
    { step: "answers", text: "All files selected, category, people or property: No, AI answer" },
    { step: "titles", text: "Red files checked, too long titles shortened", skip: "no file needed it" },
    { step: "saved", text: "Answers saved on Adobe" },
    { step: "submit", text: "Submit pressed, Adobe’s pop-up opened" },
    { step: "terms", text: "First pop-up: both boxes ticked, Continue", skip: "Adobe did not ask" },
    { step: "human", text: "Human check answered by you", skip: "Adobe did not ask" },
    { step: "chosen", text: "Last pop-up: files selected" },
    { step: "last-ready", text: "Last Submit button works" },
    { step: "last-sent", text: "Last Submit pressed", only: "real" },
    { step: "counted", text: "Files gone from tab New", only: "real" },
  ],
};

export const SHUTTER_SITE: RunSite = {
  name: "Shutterstock", short: "Shutterstock", tab: "tab Not submitted", review: "tab Pending", onePage: "one page", quotes: true,
  phases: {
    opening: "Opening the browser",
    "sign-in": "Waiting for your sign-in",
    loading: "Opening tab Not submitted",
    category: "Select all · category · Save",
    filling: "Adding title and keywords to a file without them",
    choosing: "Selecting the ready files",
    submitting: "Pressing Submit",
    human: "Waiting for your answer",
    verifying: "Checking what Shutterstock took",
  },
  turn: {
    "sign-in": ["Your turn: sign in at Shutterstock", "Sign in to Shutterstock in the browser window that opened. The run goes on by itself."],
    human: ["Your turn: Shutterstock asks something", "The app does not know this question yet: answer it in the browser window. The run then goes on by itself."],
  },
  steps: [
    { step: "signed-in", text: "Signed in to Shutterstock" },
    { step: "opened", text: "Tab Not submitted opened" },
    { step: "filled", text: "All files selected, category set, saved on Shutterstock" },
    { step: "chosen", text: "Ready files selected" },
    { step: "last-ready", text: "Submit button works" },
    { step: "last-sent", text: "Submit pressed", only: "real" },
    { step: "human", text: "Shutterstock’s question answered by you", skip: "Shutterstock did not ask", only: "real" },
    { step: "counted", text: "Files gone from tab Not submitted", only: "real" },
  ],
};

const IN_DRAFT = "all uploaded files were in tab Draft already";

export const RF123_SITE: RunSite = {
  name: "123RF", short: "123RF", tab: "tab Draft", review: "tab Pending", onePage: "one page", quotes: true, takesIn: true,
  phases: {
    opening: "Opening the browser",
    "sign-in": "Waiting for your sign-in",
    loading: "Opening tab Draft",
    ftp: "Upload content · Vectors · Commercial",
    queue: "Checking 123RF’s list of files",
    arriving: "Waiting for the files in tab Draft (1–3 minutes)",
    choosing: "Selecting all files on the page",
    submitting: "Pressing Submit",
    human: "Waiting for your answer",
    verifying: "Checking what 123RF took",
  },
  turn: {
    "sign-in": ["Your turn: sign in at 123RF", "Press Log in in the browser window that opened and sign in to 123RF. The run goes on by itself."],
    human: ["Your turn: 123RF asks something", "The app does not know this question yet: answer it in the browser window. The run then goes on by itself."],
  },
  steps: [
    { step: "signed-in", text: "Signed in to 123RF" },
    { step: "opened", text: "Tab Draft opened" },
    { step: "vectors", text: "Upload content, Vectors, Commercial, Proceed", skip: IN_DRAFT },
    { step: "via-ftp", text: "Upload via FTP pressed", skip: IN_DRAFT },
    { step: "queue", text: "123RF’s list of files checked", skip: "the FTP folder was empty" },
    { step: "proceed", text: "Proceed pressed", skip: "nothing was taken in" },
    { step: "arrived", text: "Files arrived in tab Draft", skip: "none were on their way" },
    { step: "chosen", text: "All files on the page selected" },
    { step: "last-ready", text: "Submit button works" },
    { step: "last-sent", text: "Submit pressed", only: "real" },
    { step: "human", text: "123RF’s question answered by you", skip: "123RF did not ask", only: "real" },
    { step: "counted", text: "Files gone from tab Draft", only: "real" },
  ],
};

/** Products, not files: its bar and its end window have words of their own (creativewords.ts). */
export const CREATIVE_SITE: RunSite = {
  name: "Creative Market", short: "Creative Market", tab: "Products", review: "Products", onePage: "one product", quotes: true, direct: true,
  phases: {
    opening: "Opening the browser",
    "sign-in": "Waiting for your sign-in",
    loading: "Opening Add Product",
    form: "Filling in the product",
    tags: "Adding the tags",
    files: "Uploading the ZIP and the preview",
    saving: "Saving the draft",
    publishing: "Publishing",
    human: "Waiting for your answer",
  },
  turn: {
    "sign-in": ["Your turn: sign in at Creative Market", "Sign in to Creative Market in the browser window that opened. The run goes on by itself. If it only asks whether you are human and does not let you pass: close that window, sign in once with stock_login.bat, then start again."],
    human: ["Your turn: Creative Market asks something", "The app does not know this question yet: answer it in the browser window. The run then goes on by itself."],
  },
  steps: [],
};

const SITES: Readonly<Record<AdobeJob, RunSite>> = {
  submit: ADOBE_SITE, declined: ADOBE_SITE, counts: ADOBE_SITE, shutterstock: SHUTTER_SITE, "shutter-counts": SHUTTER_SITE, "123rf": RF123_SITE, "rf123-counts": RF123_SITE, creative: CREATIVE_SITE,
};
export const siteOf = (job: AdobeJob): RunSite => SITES[job];

/** What the person must do now; null while the run works. A question the app does not know is quoted. */
export function yourTurn(site: RunSite, live: AdobeLive | null): YourTurn | null {
  const words = site.turn[live?.phase ?? ""];
  if (words === undefined) return null;
  return site.quotes === true && live?.phase === "human" && live.name !== "" ? [words[0], `${words[1]} It says: “${live.name}”`] : words;
}

/** At the start of a sentence. */
export const upper = (text: string): string => text.slice(0, 1).toUpperCase() + text.slice(1);
