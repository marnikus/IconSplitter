// ⏱ Auto upload: what comes after each look, upload and submit, and when. Every
// rule here keeps it from sending twice, or from sending on when nothing arrives.

import { describe, expect, it } from "vitest";
import { defaultsOf, afterCounts, afterSubmit, afterUpload, folderAway, AUTO_OFF, DEFAULT_AUTO, parseAuto, parseHours, parseWhole, resumed, turnedOn, withSettings, type AutoDoc } from "../src/stockupload/automodel";
import { submitEndOf } from "../src/stockupload/autodriver";
import { autoClock, autoLine } from "../src/stockupload/autowords";

const HOUR = 3_600_000, MIN = 60_000, NOW = 1_800_000_000_000;
const SET = { ...DEFAULT_AUTO, factoryId: "f1" };
const doc = (patch: Partial<AutoDoc["state"]> = {}, settings = SET, stock: AutoDoc["stock"] = "adobe-stock"): AutoDoc => ({ stock, settings, state: { ...turnedOn(NOW), ...patch } });
const counts = (inReview: number, inNew = 0, blocked: string | null = null) => ({ ok: true as const, inReview, inNew, blocked });
const end = (patch: Record<string, unknown> = {}) => ({ ok: true, code: "", reason: "", submitted: 40, left: 0, ...patch });

describe("the look at In review", () => {
  it("is done at once when it is turned on, and then every hour while enough files wait there", () => {
    expect(turnedOn(NOW)).toMatchObject({ since: NOW, step: "check", nextAt: NOW });
    const next = afterCounts(doc(), counts(50), NOW);
    expect(next).toMatchObject({ step: "check", nextAt: NOW + HOUR, last: { err: false } });
    expect(next.last?.text).toBe("50 files in review — enough, nothing added");
  });

  it("uploads only below the number, and remembers what was already in New", () => {
    expect(afterCounts(doc(), counts(49, 3), NOW)).toMatchObject({ step: "upload", nextAt: NOW, before: 3 });
  });

  it("adds nothing while Adobe takes nothing", () => {
    expect(afterCounts(doc(), counts(10, 0, "limit"), NOW)).toMatchObject({ step: "check", nextAt: NOW + HOUR });
    expect(afterCounts(doc(), counts(10, 0, "payout"), NOW).last).toMatchObject({ err: true });
  });

  it("looks again in 10 minutes when Adobe could not be read, and never uploads then", () => {
    const next = afterCounts(doc(), { ok: false, code: "page", reason: "no answer" }, NOW);
    expect(next).toMatchObject({ step: "check", nextAt: NOW + 10 * MIN, fails: 0, last: { err: true, text: "Could not look at Adobe Stock: no answer" } });
  });

  it("does not call for the person again and again when nobody came in half an hour: next hour, and off after three times", () => {
    for (const step of ["check", "arrive"] as const) {
      const next = afterCounts(doc({ step, sent: 4 }), { ok: false, code: "auth", reason: "nobody signed in" }, NOW);
      expect(next).toMatchObject({ step, nextAt: NOW + HOUR, fails: 1, last: { err: true, text: expect.stringMatching(/nobody signed in/) } });
    }
    expect(afterCounts(doc({ fails: 2 }), { ok: false, code: "auth", reason: "nobody signed in" }, NOW)).toMatchObject({ since: 0, last: { err: true } });
  });
});

describe("the upload and its way to review", () => {
  it("waits the set time, then submits once all files are in New", () => {
    const up = afterUpload(doc({ step: "uploading", before: 3 }), { files: 40, failed: 1, cancelled: false, reason: "x" }, NOW);
    expect(up).toMatchObject({ step: "arrive", nextAt: NOW + HOUR, sent: 40, looks: 0 });
    expect(afterCounts({ stock: "adobe-stock", settings: SET, state: up }, counts(20, 43), NOW)).toMatchObject({ step: "submit", nextAt: NOW });
  });

  it("a few files that never arrive hold nothing back: once no more come in 10 minutes, the rest is submitted with a warning", () => {
    const at = (state: AutoDoc["state"], inNew: number) => afterCounts({ stock: "adobe-stock", settings: SET, state }, counts(20, inNew), NOW);
    const first = at(doc({ step: "arrive", before: 3, sent: 47 }).state, 20);
    expect(first).toMatchObject({ step: "arrive", nextAt: NOW + 10 * MIN, looks: 1, seen: 20 });
    const more = at(first, 39); // Adobe is still taking them in
    expect(more).toMatchObject({ step: "arrive", nextAt: NOW + 10 * MIN, looks: 2, seen: 39 });
    const go = at(more, 39);
    expect(go).toMatchObject({ step: "submit", nextAt: NOW, fails: 0, last: { err: true } });
    expect(go.last?.text).toMatch(/39 files in tab New.*11 of the 47 uploaded files did not arrive/);
  });

  it("waits up to six looks when none has arrived yet", () => {
    let state = doc({ step: "arrive", before: 3, sent: 40 }).state;
    for (let i = 1; i <= 5; i += 1) {
      state = afterCounts({ stock: "adobe-stock", settings: SET, state }, counts(20, 3), NOW);
      expect(state).toMatchObject({ step: "arrive", nextAt: NOW + 10 * MIN, looks: i });
    }
  });

  it("a few files that could not be uploaded are a warning, not a failure", () => {
    const up = afterUpload(doc({ step: "uploading", fails: 0 }), { files: 44, failed: 3, cancelled: false, reason: "disk quota" }, NOW);
    expect(up).toMatchObject({ step: "arrive", sent: 44, fails: 0, last: { err: true, text: "44 files uploaded · 3 could not be uploaded: disk quota" } });
  });

  it("counts an upload of which nothing ever arrived as a failure, and does not submit", () => {
    const state = doc({ step: "arrive", before: 3, sent: 40, looks: 5 }).state;
    expect(afterCounts({ stock: "adobe-stock", settings: SET, state }, counts(20, 3), NOW)).toMatchObject({ step: "check", nextAt: NOW + HOUR, fails: 1, last: { err: true } });
  });

  it("goes back to looking after the submit", () => {
    const next = afterSubmit(doc({ step: "submit", sent: 40, fails: 2 }), end({ left: 2 }), NOW);
    expect(next).toMatchObject({ step: "check", nextAt: NOW + HOUR, fails: 0 });
    expect(next.last).toMatchObject({ err: true, text: "40 files sent to review · 2 stayed in tab New" }); // a warning, and it goes on
  });

  it("tries the submit again later and uploads nothing before it worked", () => {
    const again = afterSubmit(doc({ step: "submit" }), end({ ok: false, code: "page", reason: "no pop-up", submitted: 0 }), NOW);
    expect(again).toMatchObject({ step: "submit", nextAt: NOW + HOUR, fails: 1 });
    expect(afterSubmit(doc({ step: "submit", fails: 2 }), end({ ok: false, code: "limit", reason: "limit", submitted: 0 }), NOW)).toMatchObject({ step: "submit", fails: 2 }); // a limit is no fault
  });

  it("nothing uploaded: nothing to submit, the next look comes as usual", () => {
    expect(afterUpload(doc({ step: "uploading" }), { files: 0, failed: 0, cancelled: false, reason: "No line has an icon" }, NOW))
      .toMatchObject({ step: "check", nextAt: NOW + HOUR, fails: 1, last: { err: true, text: "Nothing was uploaded: No line has an icon" } });
  });
});

describe("turning off by itself", () => {
  it("after three failures in a row", () => {
    const off = afterUpload(doc({ step: "uploading", fails: 2 }), { files: 0, failed: 4, cancelled: false, reason: "sign-in refused" }, NOW);
    expect(off).toMatchObject({ since: 0, last: { err: true } });
    expect(off.last?.text).toMatch(/turned off after 3 failures in a row.*sign-in refused/i);
  });

  it("when the user presses Cancel", () => {
    expect(afterUpload(doc({ step: "uploading" }), { files: 5, failed: 0, cancelled: true, reason: null }, NOW).since).toBe(0);
    expect(afterSubmit(doc({ step: "submit" }), end({ ok: false, code: "cancelled", submitted: 0 }), NOW).since).toBe(0);
    expect(afterCounts(doc(), { ok: false, code: "cancelled", reason: "" }, NOW).since).toBe(0);
  });
});

describe("a closed or reloaded page", () => {
  it("gives a minute before anything overdue is done", () => {
    expect(resumed(doc({ nextAt: NOW - 5 * HOUR }), NOW).nextAt).toBe(NOW + MIN);
    expect(resumed(doc({ nextAt: NOW + HOUR }), NOW).nextAt).toBe(NOW + HOUR);
    expect(resumed({ stock: "adobe-stock", settings: SET, state: AUTO_OFF }, NOW)).toBe(AUTO_OFF);
  });

  it("never repeats an upload that was cut off: what arrived is submitted instead", () => {
    expect(resumed(doc({ step: "uploading", before: 3 }), NOW)).toMatchObject({ step: "arrive", nextAt: NOW + HOUR, sent: 0 });
    expect(afterCounts(doc({ step: "arrive", before: 3, sent: 0 }), counts(9, 8), NOW)).toMatchObject({ step: "submit" });
  });

  it("reads back only what is whole", () => {
    const kept = { settings: { ...SET, below: 80 }, state: doc({ step: "arrive", sent: 7 }).state };
    const { seen: _seen, ...older } = kept.state; // stored before 2026-12-23 evening: it must stay on
    expect(parseAuto("adobe-stock", JSON.stringify({ v: 1, settings: kept.settings, state: older })).state).toEqual(kept.state);
    expect(parseAuto("shutterstock", JSON.stringify({ v: 1, ...kept }))).toEqual({ stock: "shutterstock", ...kept });
    expect(parseAuto("adobe-stock", "{")).toEqual({ stock: "adobe-stock", settings: DEFAULT_AUTO, state: AUTO_OFF });
    expect(parseAuto("adobe-stock", JSON.stringify({ v: 1, settings: { below: -4, everyH: "x", times: 1.5, folder: 7 }, state: { since: 5, step: "fly", nextAt: 1 } }))).toEqual({ stock: "adobe-stock", settings: DEFAULT_AUTO, state: AUTO_OFF });
  });
});

describe("the settings", () => {
  it("take whole numbers and part hours, nothing else", () => {
    expect([parseWhole("50", 10000), parseWhole("0", 10000), parseWhole("1.5", 9), parseWhole("", 9), parseWhole("99", 9)]).toEqual([50, null, null, null, null]);
    expect([parseHours("1"), parseHours("0.5"), parseHours("0,5"), parseHours("0.1"), parseHours("999"), parseHours("x")]).toEqual([1, 0.5, 0.5, null, null, null]);
  });

  it("changed while it is on: the clock starts again with the new time", () => {
    const next = withSettings(doc({ nextAt: NOW + 5 * HOUR }), { ...SET, everyH: 2 }, NOW);
    expect(next.state).toMatchObject({ step: "check", nextAt: NOW + 2 * HOUR });
    expect(withSettings(doc({ nextAt: NOW + 5 * HOUR }), { ...SET }, NOW).state.nextAt).toBe(NOW + 5 * HOUR); // saved for the other stock: this clock goes on
    expect(withSettings(doc({ step: "arrive", nextAt: NOW + 5 * HOUR }), { ...SET, waitH: 0.5 }, NOW).state.nextAt).toBe(NOW + HOUR / 2);
    expect(withSettings({ stock: "adobe-stock", settings: SET, state: AUTO_OFF }, SET, NOW).state).toBe(AUTO_OFF);
  });
});

describe("the words", () => {
  it("say when the next look is and what it may add", () => {
    expect([autoClock(HOUR + 61_000), autoClock(59_400), autoClock(-5)]).toEqual(["1:01:01", "0:01:00", "0:00:00"]);
    const at = (patch: Partial<AutoDoc["state"]>) => autoLine(doc({ nextAt: NOW + 90_000, ...patch }), { icons: 40, files: 41, name: "Adobe v1", problem: null }, NOW);
    expect(at({})).toEqual({ clock: "0:01:30", what: "Next look at Adobe Stock", then: "fewer than 50 files in review: adds 41 files (40 icons) with “Adobe v1”" });
    expect(at({ step: "arrive", sent: 41 })).toMatchObject({ what: "Next: Adobe submit", then: "41 files were uploaded; once they are in tab New, everything there is submitted" });
    expect(at({ step: "uploading" })).toMatchObject({ clock: "", what: "Uploading now" });
    expect(autoLine(doc(), { icons: 0, files: 0, name: "Adobe v1", problem: "Everything listed is already on Adobe Stock." }, NOW).then).toContain("cannot add anything now: Everything listed");
  });
});

describe("123RF: what goes over FTP is in no tab until the submit takes it in", () => {
  const rf123 = (patch: Partial<AutoDoc["state"]> = {}, settings = { ...SET, folder: "hand-made", waitH: 0.25 }) => doc(patch, settings, "123rf");
  const uploaded = afterUpload(rf123({ step: "uploading", before: 1 }), { files: 28, failed: 0, cancelled: false, reason: null }, NOW);

  it("so after the upload comes the submit, not a look for the files; a quarter of an hour later when nothing else is set", () => {
    expect(uploaded).toMatchObject({ step: "submit", nextAt: NOW + HOUR / 4, sent: 28 });
    expect([defaultsOf("123rf").waitH, defaultsOf("adobe-stock").waitH, parseAuto("123rf", null).settings.waitH]).toEqual([0.25, 1, 0.25]);
    expect(resumed(rf123({ step: "uploading" }), NOW)).toMatchObject({ step: "submit", nextAt: NOW + HOUR / 4, sent: 0 });
  });

  it("says so in its line", () => {
    expect(autoLine(rf123({ ...uploaded, nextAt: NOW + 90_000 }), null, NOW)).toEqual({ clock: "0:01:30", what: "Next: 123RF submit", then: "28 files were uploaded; 123RF takes them in, then everything in tab Draft is submitted" });
    expect(autoLine(rf123({ step: "submit", nextAt: NOW + 90_000 }), null, NOW).then).toBe("everything in tab Draft is submitted; until then nothing is added");
    expect(afterCounts(rf123(), counts(50), NOW).last?.text).toBe("50 files in review — enough, nothing added");
  });

  it("other settings start that wait again, but not the longer one after a failure", () => {
    const sooner = { ...SET, folder: "hand-made", waitH: 2 };
    expect(withSettings(rf123(uploaded), sooner, NOW).state.nextAt).toBe(NOW + 2 * HOUR);
    expect(withSettings(rf123({ ...uploaded, fails: 1, nextAt: NOW + 5 * HOUR }), sooner, NOW).state.nextAt).toBe(NOW + 5 * HOUR);
  });

  it("goes on after the submit, and warns of icons that did not come", () => {
    expect(afterSubmit(rf123(uploaded), end({ submitted: 14, left: 0 }), NOW)).toMatchObject({ step: "check", nextAt: NOW + HOUR, last: { err: false, text: "14 files sent to review" } });
    expect(afterSubmit(rf123(uploaded), end({ submitted: 13, left: 0, away: 1 }), NOW)).toMatchObject({ step: "check", fails: 0, last: { err: true, text: "13 files sent to review · 1 did not arrive in tab Draft" } });
  });

  it("comes back in half an hour for files 123RF still works on, a few times, and adds nothing before (2026-12-30)", () => {
    const first = afterSubmit(rf123(uploaded), end({ submitted: 10, coming: 2 }), NOW);
    expect(first).toMatchObject({ step: "submit", nextAt: NOW + 30 * MIN, sent: 2, looks: 1, fails: 0, last: { err: false, text: "10 files sent to review · 123RF still works on 2 — looks for them in 30 minutes" } });
    expect(autoLine(rf123({ ...first, nextAt: NOW + 90_000 }), null, NOW).then).toBe("123RF still works on 2 files; once they are in tab Draft, everything there is submitted");
    expect(afterSubmit(rf123(first), end({ submitted: 0, coming: 2 }), NOW)).toMatchObject({ step: "submit", looks: 2, fails: 0 });
    expect(afterSubmit(rf123({ ...first, looks: 4 }), end({ submitted: 0, coming: 2 }), NOW)).toMatchObject({ step: "check", fails: 0, last: { err: true, text: "0 files sent to review · 123RF still works on 2" } });
    expect(afterSubmit(rf123(first), end({ submitted: 1, coming: 1, away: 1, left: 1 }), NOW).last?.text).toBe("1 file sent to review · 1 stayed in tab Draft · 1 did not arrive in tab Draft · 123RF still works on 1 — looks for them in 30 minutes");
    expect(afterSubmit(rf123(first), end({ submitted: 2 }), NOW)).toMatchObject({ step: "check", last: { err: false, text: "2 files sent to review" } });
  });

  it("files 123RF lists as unsuccessful are told as marked for a second attempt (2026-12-30)", () => {
    const some = afterSubmit(rf123(uploaded), end({ submitted: 10, coming: 1, again: 2 }), NOW);
    expect(some).toMatchObject({ step: "submit", last: { err: false, text: "10 files sent to review · 123RF still works on 1 · ↻ 2 marked for a second attempt — looks for them in 30 minutes" } });
    expect(afterSubmit(rf123(uploaded), end({ submitted: 10, again: 2 }), NOW)).toMatchObject({ step: "check", fails: 0, last: { err: true, text: "10 files sent to review · ↻ 2 marked for a second attempt" } });
    const none = afterSubmit(rf123(uploaded), end({ submitted: 0, again: 14 }), NOW); // it must not send the same files for ever
    expect(none).toMatchObject({ step: "check", fails: 1, last: { err: true, text: "123RF took in none of the 28 files uploaded · ↻ 14 marked for a second attempt" } });
    const later = afterSubmit(rf123({ ...uploaded, sent: 2, looks: 1 }), end({ submitted: 0, again: 2 }), NOW); // the others went before: no failure
    expect(later).toMatchObject({ step: "check", fails: 0, last: { err: true, text: "0 files sent to review · ↻ 2 marked for a second attempt" } });
  });

  it("files of an earlier upload that 123RF never finished are no reason to come back; those it came back for are (2026-12-30)", () => {
    expect(afterSubmit(rf123(uploaded), end({ submitted: 48, older: 2 }), NOW)).toMatchObject({ step: "check", nextAt: NOW + HOUR, fails: 0, last: { err: false, text: "48 files sent to review" } });
    const back = rf123({ ...uploaded, step: "submit", sent: 2, looks: 1 });
    expect(afterSubmit(back, end({ submitted: 0, older: 2 }), NOW)).toMatchObject({ step: "submit", looks: 2, fails: 0, last: { text: "0 files sent to review · 123RF still works on 2 — looks for them in 30 minutes" } });
    expect(afterSubmit(rf123({ ...back.state, looks: 4 }), end({ submitted: 0, older: 2 }), NOW)).toMatchObject({ step: "check", fails: 0 });
  });

  it("tells those files from the ones that did not arrive", () => {
    const stuck = [{ id: "1", name: "a", reason: "", away: true }, { id: "2", name: "b", reason: "", away: true }, { id: "3", name: "", reason: "" }];
    const queue = { id: "4", name: "c", reason: "", away: true, unsuccessful: "queue" as const }, refused = { ...queue, id: "5", name: "d", unsuccessful: "refused" as const };
    const run = { ok: true, code: "", reason: "", submitted: 5, shortened: 0, submits: 1, tried: null, unsure: 0, stuck, trial: false, steps: null, inNew: 1 };
    expect(submitEndOf({ ...run, settled: { at: 1, left: 2, maybe: 0 } })).toEqual({ ok: true, code: "", reason: "", submitted: 5, left: 1, away: 1, coming: 1, again: 0, older: 0 });
    expect(submitEndOf({ ...run, stuck: [...stuck, queue, refused], settled: { at: 1, left: 2, maybe: 2 } })).toMatchObject({ left: 1, away: 1, coming: 2, again: 2 });
    expect(submitEndOf(run)).toMatchObject({ left: 1, away: 2, coming: 0, again: 0 });
    expect(submitEndOf({ ...run, leftover: [{ name: "x", why: "", unsuccessful: "queue" }, { name: "y", why: "", unsuccessful: "refused" }] })).toMatchObject({ coming: 0, again: 0, older: 1 });
  });

  it("an upload of which nothing came is a failure: it must not go on filling the FTP folder", () => {
    expect(afterSubmit(rf123(uploaded), end({ submitted: 0, left: 0 }), NOW)).toMatchObject({ step: "check", fails: 1, last: { err: true, text: expect.stringMatching(/None of the 28 files uploaded came to tab Draft/) } });
    expect(afterSubmit(rf123({ step: "submit", sent: 0 }), end({ submitted: 0, left: 0 }), NOW)).toMatchObject({ step: "check", fails: 0, last: { err: false } }); // cut off, or sent before
  });

  it("a submit that failed is tried again, nothing is added before; what it had sent is not missed the next time", () => {
    const again = afterSubmit(rf123(uploaded), end({ ok: false, code: "page", reason: "Draft did not finish loading", submitted: 0 }), NOW);
    expect(again).toMatchObject({ step: "submit", nextAt: NOW + HOUR, fails: 1, sent: 28 });
    expect(afterSubmit(rf123(uploaded), end({ ok: false, code: "page", reason: "x", submitted: 9 }), NOW)).toMatchObject({ step: "submit", fails: 1, sent: 0 });
  });
});

describe("Shutterstock", () => {
  const FOLDER = { ...SET, folder: "hand-made" };
  const shutter = (patch: Partial<AutoDoc["state"]> = {}) => doc(patch, FOLDER, "shutterstock");

  it("goes through the same circle in its own words", () => {
    expect(afterCounts(shutter(), counts(49, 3), NOW)).toMatchObject({ step: "upload", before: 3 });
    const said = [
      afterCounts(shutter({ step: "arrive", before: 3, sent: 40 }), counts(20, 20), NOW), afterCounts(shutter({ step: "arrive", before: 3, sent: 40, looks: 3, seen: 30 }), counts(20, 30), NOW),
      afterCounts(shutter({ step: "arrive", before: 3, sent: 40, looks: 5 }), counts(20, 3), NOW), afterCounts(shutter(), { ok: false, code: "page", reason: "no answer" }, NOW),
      afterCounts(shutter(), { ok: false, code: "auth", reason: "nobody signed in" }, NOW), afterSubmit(shutter({ step: "submit" }), end({ left: 2 }), NOW), afterSubmit(shutter({ step: "submit" }), end({ submitted: 0 }), NOW),
    ].map((state) => state.last!.text);
    expect(said[0]).toBe("20 files in tab Not submitted, 23 still missing — looks again in 10 minutes");
    expect(said[1]).toBe("30 files in tab Not submitted — 13 of the 40 uploaded files did not arrive — submitting");
    expect(said[5]).toBe("40 files sent to review · 2 stayed in tab Not submitted");
    expect(said[6]).toBe("Tab Not submitted was empty — nothing to submit");
    expect(said.join(" ")).not.toMatch(/Adobe|tab New/);
    const line = (patch: Partial<AutoDoc["state"]>, hold?: "folder" | "turn") => autoLine(shutter({ nextAt: NOW + 90_000, ...patch }), null, NOW, hold);
    expect(line({}).what).toBe("Next look at Shutterstock");
    expect(line({ step: "arrive", sent: 4 })).toMatchObject({ what: "Next: Shutterstock submit", then: expect.stringMatching(/in tab Not submitted/) });
    expect(line({}, "turn").what).toBe("Next look at Shutterstock"); // its clock still runs
    expect(line({ nextAt: NOW }, "turn").what).toBe("Its turn comes next");
    expect(line({}, "folder").what).toBe("Waits for the folder “hand-made”");
  });

  it("belongs to one folder: with another one open, or none, it waits", () => {
    expect([folderAway(shutter(), "hand-made"), folderAway(shutter(), "other"), folderAway(shutter(), ""), folderAway(doc(), "other")]).toEqual([false, true, true, false]);
  });
});
