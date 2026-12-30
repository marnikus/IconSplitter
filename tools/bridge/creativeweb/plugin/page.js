// page.js — the plugin's hands inside Creative Market's page: runs one of the robot's steps (steps.js), and does what a
// browser under remote control does itself: puts files into a field, types text. It lives beside the page's own
// scripts, not among them, and only in the tab the plugin opened (worker.js).
/* global document, DataTransfer, Event, File */
(() => {
  const pieces = new Map();
  const own = {
    /** A piece of a file, sent before the file itself. */
    take({ file, at, piece }) {
      if (at === 0) pieces.set(file, []);
      pieces.get(file).push(Uint8Array.fromBase64(piece));
      return true;
    },
    attach({ selector, files }) {
      const field = document.querySelector(selector), box = new DataTransfer();
      for (const [k, { name, type }] of files.entries()) box.items.add(new File(pieces.get(k) ?? [], name, { type }));
      pieces.clear();
      if (field === null) return false;
      field.files = box.files;
      for (const heard of ["input", "change"]) field.dispatchEvent(new Event(heard, { bubbles: true }));
      return true;
    },
    write: (text) => document.execCommand("insertText", false, text),
  };
  globalThis.iconSplitterPage = async (what, arg) => {
    try {
      return { value: await (Object.hasOwn(own, what) ? own[what](arg) : globalThis.iconSplitterSteps(what, arg)) ?? null };
    } catch (err) {
      return { wrong: String(err?.message ?? err).slice(0, 200) };
    }
  };
})();
