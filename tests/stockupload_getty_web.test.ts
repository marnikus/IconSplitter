// The Getty web target inside the batch runner: every selected icon in one
// browser upload, JPEG first with an optional EPS, one shared batch, one close.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildStockUploadPlan } from "../src/lib/stockupload/plan";
import { GETTY_WEB_PRESET } from "../src/lib/stockupload/presets";
import { GETTY_WEB_SUBMISSION_TYPE } from "../src/lib/stockupload/gettyweb";
import { discoverExportedItems } from "../src/lib/stockupload/discovery";
import { newExportRecord, serializeExportRecord } from "../src/lib/upload/export";
import { DEFAULT_UPLOAD_SETTINGS } from "../src/lib/upload/settings";
import { getStockHistory, resetStockHistory } from "../src/stockupload/historystore";
import { resetUploadJournal } from "../src/stockupload/journal";
import { executeStockUploadBatch } from "../src/stockupload/runupload";
import { progressLabel, settledFiles, watchGettyProgress } from "../src/stockupload/gettywebprogress";
import type { GettyWebProgress } from "../src/lib/stockupload/gettyprogress";
import { resetRowBadges } from "../src/upload/rowbadgestore";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import type { GettyWebUploadInput } from "../src/lib/stockupload/gettywebclient";

function addExported(root: FakeDir, id: string, dir: string, stem: string, formats: { jpg: boolean; eps: boolean }): void {
  const exportDir = `${dir}/export`;
  const rec = newExportRecord({
    pair: { id, base: stem, suffix: "", dir },
    source: { svgPath: `${dir}/${stem}_AI.svg`, version: 1, approval: "approved", fingerprint: "10:1" },
    settings: { defaults: DEFAULT_UPLOAD_SETTINGS, overrides: {}, effective: DEFAULT_UPLOAD_SETTINGS, fingerprint: "f" },
    svgo: { enabled: true, version: "3", config: "default", beforeBytes: 10, afterBytes: 10, beforeHash: "0", afterHash: "0" },
    epsEnabled: formats.eps,
    now: "2026-10-27T10:00:00.000Z",
  });
  rec.stage = "committed";
  rec.status = "processed";
  rec.timestamps.committedAt = "2026-10-27T10:01:00.000Z";
  rec.outputs = {
    svg: null,
    jpg: formats.jpg ? { path: `${exportDir}/${stem}.jpg`, bytes: 14, hash: "sha256:j" } : null,
    eps: formats.eps ? { path: `${exportDir}/${stem}.eps`, bytes: 16, hash: "sha256:e" } : null,
  };
  let cur = root;
  for (const seg of exportDir.split("/")) {
    const next = (cur.children.get(seg) as FakeDir | undefined) ?? new FakeDir(seg);
    cur.children.set(seg, next);
    cur = next;
  }
  const json = serializeExportRecord(rec);
  cur.children.set("export.json", new FakeFile("export.json", json.length, 1000, json));
  if (formats.jpg) cur.children.set(`${stem}.jpg`, new FakeFile(`${stem}.jpg`, 14, 1000, "jpeg-bytes-123"));
  if (formats.eps) cur.children.set(`${stem}.eps`, new FakeFile(`${stem}.eps`, 16, 1000, "%!PS-Adobe-3.0\n"));
}

function planFor(items: Awaited<ReturnType<typeof discoverExportedItems>>["items"], formats = { raster: true, svg: false, eps: true, zip: false }) {
  return buildStockUploadPlan({
    items, checkedIds: items.map((i) => i.id), presets: [GETTY_WEB_PRESET],
    checkedTargets: [GETTY_WEB_PRESET.id], formats,
  });
}

afterEach(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  localStorage.clear();
  resetStockHistory();
  resetUploadJournal();
  resetRowBadges();
});

describe("Getty web upload in the batch runner", () => {
  it("sends every selected pair in one upload call, then closes the session once", async () => {
    const root = new FakeDir("ws");
    addExported(root, "icon-1", "a", "star_01", { jpg: true, eps: true });
    addExported(root, "icon-2", "b", "moon_02", { jpg: true, eps: true });
    const found = await discoverExportedItems(root);
    const plan = planFor(found.items);

    const sent: GettyWebUploadInput[] = [];
    const closed: string[] = [];
    const finished: string[] = [];
    const summary = await executeStockUploadBatch(plan, {
      root,
      bridgeUrl: "http://127.0.0.1:47391",
      signal: new AbortController().signal,
      loadCreds: async () => ({ username: "contributor@example.com", password: "GettyPass!42" }),
      gettyWebUploadFn: async (input) => {
        sent.push(input);
        return {
          ok: true,
          batchId: "68445204",
          accepted: input.icons.flatMap((icon) => icon.files.map((f) => f.name)),
          completed: false,
          completion: null,
          metadata: [],
        };
      },
      finishGettyWebFn: async (input) => {
        finished.push(input.sessionKey);
        return {
          ok: true, batchId: "68445204", accepted: [], completed: true,
          completion: { clicked: true, label: "SUBMIT", confirmed: true }, metadata: [],
        };
      },
      closeGettyWebFn: async (_url, sessionKey) => { closed.push(sessionKey); },
    });

    expect(summary).toMatchObject({ uploadedFiles: 4, failedFiles: 0, cancelled: false });
    // All pairs at once: one request, not one per icon.
    expect(sent).toHaveLength(1);
    expect(sent[0].icons.map((icon) => icon.files.map((f) => f.name))).toEqual([
      ["star_01.jpg", "star_01.eps"], ["moon_02.jpg", "moon_02.eps"],
    ]);
    expect(sent[0].submissionType).toBe(GETTY_WEB_SUBMISSION_TYPE);
    // Getty's batch name is the date and the size — no product name in it.
    expect(sent[0].batchName).toMatch(/^\d{4}-\d{2}-\d{2} \(2 icons\)$/);
    // One batch for all icons: nobody submits per icon, the run finishes once.
    expect(sent[0].complete).toBe(false);
    expect(finished).toEqual([sent[0].sessionKey]);
    expect(summary.lastError).toBeNull();
    expect(closed).toEqual([sent[0].sessionKey]);
    expect(sent[0].creds.password).toBe("GettyPass!42");
  });

  it("shows Getty's own per-file progress while the one upload is in flight", async () => {
    vi.useFakeTimers();
    const root = new FakeDir("ws");
    addExported(root, "icon-1", "a", "star_01", { jpg: true, eps: true });
    addExported(root, "icon-2", "b", "moon_02", { jpg: true, eps: true });
    const found = await discoverExportedItems(root);
    const labels: string[] = [];
    let release: (() => void) | null = null;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const run = executeStockUploadBatch(planFor(found.items), {
      root,
      bridgeUrl: "http://127.0.0.1:47391",
      signal: new AbortController().signal,
      loadCreds: async () => ({ username: "contributor@example.com", password: "GettyPass!42" }),
      onProgress: (step) => labels.push(step.label),
      gettyWebUploadFn: async (input) => {
        await gate;
        return {
          ok: true, batchId: "68565609",
          accepted: input.icons.flatMap((icon) => icon.files.map((f) => f.name)),
          failed: [], completed: false, completion: null, metadata: [],
        };
      },
      gettyWebProgressFn: async () => ({
        phase: "uploading", total: 4, uploaded: 2, failed: 0, listed: 3, reloads: 0,
      }),
      finishGettyWebFn: async () => ({
        ok: true, batchId: "68565609", accepted: [], completed: true,
        completion: { clicked: true, label: "SUBMIT", confirmed: true }, metadata: [],
      }),
      closeGettyWebFn: async () => undefined,
    });
    await vi.advanceTimersByTimeAsync(2100);
    release!();
    await run;
    // While the bytes move the panel counts what Getty already has.
    expect(labels.some((line) => line.includes("Getty Images (web upload): 2 of 4 file(s) uploaded"))).toBe(true);
  });

  it("counts a bar as finished only on the chips, not on the files arriving", () => {
    // The user's batch: every file had arrived, Getty had validated 5 of 7, and
    // the bar still showed 7 of 7 done — the arrival count is not progress.
    const arrived = { phase: "uploading", total: 7, uploaded: 7, failed: 0, listed: 7, reloads: 0 };
    expect(settledFiles(arrived)).toBe(7);
    const verifying = { ...arrived, phase: "metadata", ready: 5 };
    expect(settledFiles(verifying)).toBe(5);
    // A rejected file counts at once: it will never turn ready.
    expect(settledFiles({ ...verifying, failed: 1 })).toBe(6);
    expect(progressLabel(verifying, "Getty Images (web upload)"))
      .toBe("Getty Images (web upload): 5 of 7 file(s) ready to submit, 2 not ready yet");
    expect(progressLabel({ ...arrived, failed: 1 }, "Getty Images (web upload)"))
      .toBe("Getty Images (web upload): 7 of 7 file(s) uploaded, 1 failed");
  });

  it("draws every batch at random instead of taking the list in order", async () => {
    const root = new FakeDir("ws");
    addExported(root, "icon-1", "a", "star_01", { jpg: true, eps: true });
    addExported(root, "icon-2", "b", "moon_02", { jpg: true, eps: true });
    const found = await discoverExportedItems(root);
    const send = async (random: boolean, rng?: () => number): Promise<string[][]> => {
      const sent: string[][] = [];
      await executeStockUploadBatch(planFor(found.items), {
        root,
        bridgeUrl: "http://127.0.0.1:47391",
        signal: new AbortController().signal,
        loadCreds: async () => ({ username: "contributor@example.com", password: "GettyPass!42" }),
        gettyWebMaxIcons: 1,
        gettyWebRandomBatches: random,
        gettyWebRandomFn: rng,
        gettyWebUploadFn: async (input) => {
          sent.push(input.icons.flatMap((icon) => icon.files.map((file) => file.name)));
          return {
            ok: true, batchId: "b", accepted: input.icons.flatMap((icon) => icon.files.map((f) => f.name)),
            failed: [], completed: false, completion: null, metadata: [],
          };
        },
        finishGettyWebFn: async () => ({
          ok: true, batchId: "b", accepted: [], completed: true,
          completion: { clicked: true, label: "SUBMIT", confirmed: true }, metadata: [],
        }),
        closeGettyWebFn: async () => undefined,
      });
      return sent;
    };
    // Off: the list order, first icon first.
    expect((await send(false))[0]).toEqual(["star_01.jpg", "star_01.eps"]);
    // On: a shuffle of the whole selection decides who goes into batch 1. A batch
    // of one icon has nothing to sort, so it carries the first rank.
    const shuffled = await send(true, () => 0);
    expect(shuffled).toEqual([
      ["0001-moon_02.jpg", "0001-moon_02.eps"], ["0001-star_01.jpg", "0001-star_01.eps"],
    ]);
  });

  it("also mixes the icons inside a random batch, not just between batches", async () => {
    // Similar stems sit next to each other in the list, so a drawn slice of the
    // list still keeps them together: the batch itself is shuffled too.
    const root = new FakeDir("ws");
    addExported(root, "icon-1", "a", "star_01", { jpg: true, eps: true });
    addExported(root, "icon-2", "b", "moon_02", { jpg: true, eps: true });
    addExported(root, "icon-3", "c", "sun_03", { jpg: true, eps: true });
    const found = await discoverExportedItems(root);
    const send = async (random: boolean, rng?: () => number): Promise<string[][]> => {
      const sent: string[][] = [];
      await executeStockUploadBatch(planFor(found.items), {
        root,
        bridgeUrl: "http://127.0.0.1:47391",
        signal: new AbortController().signal,
        loadCreds: async () => ({ username: "contributor@example.com", password: "GettyPass!42" }),
        gettyWebMaxIcons: 3,
        gettyWebRandomBatches: random,
        gettyWebRandomFn: rng,
        gettyWebUploadFn: async (input) => {
          sent.push(input.icons.flatMap((icon) => icon.files.map((file) => file.name)));
          return {
            ok: true, batchId: "b", accepted: input.icons.flatMap((icon) => icon.files.map((f) => f.name)),
            failed: [], completed: false, completion: null, metadata: [],
          };
        },
        finishGettyWebFn: async () => ({
          ok: true, batchId: "b", accepted: [], completed: true,
          completion: { clicked: true, label: "SUBMIT", confirmed: true }, metadata: [],
        }),
        closeGettyWebFn: async () => undefined,
      });
      return sent;
    };
    // Off: the list order, as the user sees it.
    expect(await send(false)).toEqual([[
      "star_01.jpg", "star_01.eps", "moon_02.jpg", "moon_02.eps", "sun_03.jpg", "sun_03.eps",
    ]]);
    // On: one draw picks the members ([b, c, a]), the next draw mixes them inside
    // the batch ([c, a, b]) — never the drawn order itself — and each icon leaves
    // with a rank in front of its name so the page's own sort cannot undo it.
    expect(await send(true, () => 0)).toEqual([[
      "0001-sun_03.jpg", "0001-sun_03.eps", "0002-star_01.jpg", "0002-star_01.eps",
      "0003-moon_02.jpg", "0003-moon_02.eps",
    ]]);
  });

  it("keeps the two sizes of one picture apart inside a random batch", async () => {
    // A draw can put snow_01 next to snow_02; the batch is then dealt so the
    // neighbouring picture goes between them.
    const root = new FakeDir("ws");
    addExported(root, "icon-1", "a", "snow_01", { jpg: true, eps: true });
    addExported(root, "icon-2", "b", "snow_02", { jpg: true, eps: true });
    addExported(root, "icon-3", "c", "wheel_01", { jpg: true, eps: true });
    addExported(root, "icon-4", "d", "wheel_02", { jpg: true, eps: true });
    const found = await discoverExportedItems(root);
    const sent: string[][] = [];
    const summary = await executeStockUploadBatch(planFor(found.items), {
      root,
      bridgeUrl: "http://127.0.0.1:47391",
      signal: new AbortController().signal,
      loadCreds: async () => ({ username: "contributor@example.com", password: "GettyPass!42" }),
      gettyWebMaxIcons: 4,
      gettyWebRandomBatches: true,
      gettyWebRandomFn: () => 0,
      gettyWebUploadFn: async (input) => {
        sent.push(input.icons.map((icon) => icon.files[0].name));
        return {
          ok: true, batchId: "b", accepted: input.icons.flatMap((icon) => icon.files.map((f) => f.name)),
          failed: [], completed: false, completion: null, metadata: [],
        };
      },
      finishGettyWebFn: async () => ({
        ok: true, batchId: "b", accepted: [], completed: true,
        completion: { clicked: true, label: "SUBMIT", confirmed: true }, metadata: [],
      }),
      closeGettyWebFn: async () => undefined,
    });
    // Getty lists a batch by file name, so the batch travels ranked: sorted by
    // name it is the spread order, and no two sizes of one picture are neighbours.
    expect(sent[0]).toEqual([
      "0001-wheel_01.jpg", "0002-snow_01.jpg", "0003-wheel_02.jpg", "0004-snow_02.jpg",
    ]);
    // Sorted by name — what the page shows — the spread is still in place.
    const byName = [...sent[0]].sort();
    expect(byName).toEqual([
      "0001-wheel_01.jpg", "0002-snow_01.jpg", "0003-wheel_02.jpg", "0004-snow_02.jpg",
    ]);
    // The numbers go up in the order the request carries them: 0001, 0002, …
    expect([...sent[0]].map((name) => name.slice(0, 4))).toEqual(["0001", "0002", "0003", "0004"]);
    // Getty's answer names the staged files; every icon is still read by its own
    // real name, so nothing is reported as "never listed".
    expect(summary.uploadedFiles).toBe(8);
    expect(summary.lastError).toBeNull();
  });

  it("carries what the helper waits for, and a way to skip it, into the panel's step", async () => {
    vi.useFakeTimers();
    try {
      const root = new FakeDir("ws");
      addExported(root, "icon-1", "a", "star_01", { jpg: true, eps: true });
      const found = await discoverExportedItems(root);
      const steps: Array<Record<string, unknown>> = [];
      const skips: string[] = [];
      let reading: Record<string, unknown> | null = null;
      let gate: () => void = () => undefined;
      const run = executeStockUploadBatch(planFor(found.items), {
        root,
        bridgeUrl: "http://127.0.0.1:47391",
        signal: new AbortController().signal,
        loadCreds: async () => ({ username: "contributor@example.com", password: "GettyPass!42" }),
        onProgress: (step) => steps.push({ ...step }),
        gettyWebUploadFn: async (input) => {
          reading = {
            phase: "uploading", batch: 1, total: 2, uploaded: 0, failed: 0, listed: 0, reloads: 0,
            wait: { kind: "files", reason: "nothing new", next: "reload the Getty page", remainingMs: 21_000, attempt: 1, of: 2, skippable: true },
          };
          await new Promise<void>((resolve) => { gate = resolve; });
          return { ok: true, batchId: "b", accepted: input.icons.flatMap((icon) => icon.files.map((file) => file.name)), failed: [], completed: false, completion: null, metadata: [] };
        },
        gettyWebProgressFn: async () => reading as unknown as GettyWebProgress | null,
        gettyWebSkipWaitFn: async (_url, key) => { skips.push(key); return true; },
        finishGettyWebFn: async () => ({ ok: true, batchId: "b", accepted: [], completed: true, completion: { clicked: true, label: "SUBMIT", confirmed: true }, metadata: [] }),
        closeGettyWebFn: async () => undefined,
      });
      await vi.advanceTimersByTimeAsync(2500);
      const withWait = steps.filter((step) => step.wait !== undefined);
      expect(withWait.length).toBeGreaterThan(0);
      const last = withWait[withWait.length - 1] as { wait: { next: string; remainingMs: number; readAt: number; skippable: boolean }; skipWait: () => void };
      expect(last.wait).toMatchObject({ next: "reload the Getty page", remainingMs: 21_000, skippable: true });
      expect(typeof last.wait.readAt).toBe("number");
      last.skipWait();
      expect(skips).toHaveLength(1);
      // the helper moved on: the next reading says what it is doing now
      reading = { phase: "uploading", batch: 1, total: 2, uploaded: 0, failed: 0, listed: 0, reloads: 1, activity: "Reloading the Getty page (reload 1 of 2)…" };
      await vi.advanceTimersByTimeAsync(2500);
      expect(steps.some((step) => step.activity === "Reloading the Getty page (reload 1 of 2)…" && step.wait === undefined)).toBe(true);
      gate();
      await run;
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the bar's total across batches instead of restarting at every 100 icons", async () => {
    // Batch 1's icons were validated, so batch 2 starts from them: the panel used
    // to fall back to batch 2's own counts (0 of 418) and never recovered.
    vi.useFakeTimers();
    try {
      const root = new FakeDir("ws");
      addExported(root, "icon-1", "a", "star_01", { jpg: true, eps: true });
      addExported(root, "icon-2", "b", "moon_02", { jpg: true, eps: true });
      const found = await discoverExportedItems(root);
      const steps: Array<{ done: number; total: number; label: string; phase?: string }> = [];
      const gates: Array<() => void> = [];
      let reading: Record<string, unknown> | null = null;
      let batch = 0;
      const run = executeStockUploadBatch(planFor(found.items), {
        root,
        bridgeUrl: "http://127.0.0.1:47391",
        signal: new AbortController().signal,
        loadCreds: async () => ({ username: "contributor@example.com", password: "GettyPass!42" }),
        onProgress: (step) => steps.push({ ...step }),
        gettyWebMaxIcons: 1,
        gettyWebUploadFn: async (input) => {
          batch += 1;
          reading = { phase: "uploading", batch, total: 2, uploaded: 2, failed: 0, listed: 2, reloads: 0 };
          await new Promise<void>((resolve) => gates.push(resolve));
          return {
            ok: true, batchId: "b",
            accepted: input.icons.flatMap((icon) => icon.files.map((file) => file.name)),
            failed: [], completed: false, completion: null, metadata: [],
          };
        },
        gettyWebProgressFn: async () => reading as unknown as GettyWebProgress | null,
        finishGettyWebFn: async () => ({
          ok: true, batchId: "b", accepted: [], completed: true,
          completion: { clicked: true, label: "SUBMIT", confirmed: true }, metadata: [],
        }),
        closeGettyWebFn: async () => undefined,
      });
      await vi.advanceTimersByTimeAsync(2500);
      // Batch 1 verified: every card carries the chip.
      reading = { phase: "metadata", batch: 1, total: 2, uploaded: 2, ready: 2, failed: 0, listed: 2, reloads: 0 };
      await vi.advanceTimersByTimeAsync(2500);
      gates.shift()!();
      await vi.advanceTimersByTimeAsync(2500);
      // Batch 2 is in flight: its own counts are 2 of 2, plus the 2 already done.
      await vi.advanceTimersByTimeAsync(2500);
      reading = { phase: "metadata", batch: 2, total: 2, uploaded: 2, ready: 2, failed: 0, listed: 2, reloads: 0 };
      await vi.advanceTimersByTimeAsync(2500);
      gates.shift()!();
      await run;
      const second = steps.filter((step) => step.label.includes("batch 2/2"));
      expect(second.length).toBeGreaterThan(0);
      // Never restarts at 0 once batch 2 owns the page...
      expect(Math.min(...second.map((step) => step.done))).toBeGreaterThanOrEqual(2);
      // ...and batch 2's verified cards land on top of batch 1's.
      expect(second.some((step) => step.done === 4)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("says so when Getty's page had to be reloaded to get moving", () => {
    const base = { phase: "uploading", total: 14, uploaded: 5, failed: 2, listed: 14 };
    expect(progressLabel({ ...base, reloads: 0 }, "Getty Images (web upload)"))
      .toBe("Getty Images (web upload): 5 of 14 file(s) uploaded, 2 failed");
    expect(progressLabel({ ...base, reloads: 1 }, "Getty Images (web upload)"))
      .toContain("page reloaded");
  });

  it("verifies the bar against the cards turning Ready to submit", async () => {
    vi.useFakeTimers();
    const root = new FakeDir("ws");
    addExported(root, "icon-1", "a", "star_01", { jpg: true, eps: true });
    addExported(root, "icon-2", "b", "moon_02", { jpg: true, eps: true });
    const found = await discoverExportedItems(root);
    const steps: Array<{ done: number; total: number; label: string; phase?: string }> = [];
    let release: (() => void) | null = null;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let polls = 0;
    const run = executeStockUploadBatch(planFor(found.items), {
      root,
      bridgeUrl: "http://127.0.0.1:47391",
      signal: new AbortController().signal,
      loadCreds: async () => ({ username: "contributor@example.com", password: "GettyPass!42" }),
      onProgress: (step) => steps.push({ ...step }),
      gettyWebUploadFn: async (input) => {
        await gate;
        return {
          ok: true, batchId: "68565609",
          accepted: input.icons.flatMap((icon) => icon.files.map((f) => f.name)),
          failed: [], completed: false, completion: null, metadata: [],
        };
      },
      // The helper has no session for the first polls (its 404), then reports the
      // metadata save: every file has arrived, and the cards turn ready one by one.
      gettyWebProgressFn: async () => {
        polls += 1;
        if (polls <= 2) return null;
        // The transfer is done; the cards turn "Ready to submit" one by one.
        return { phase: "metadata", total: 4, uploaded: 4, ready: polls >= 4 ? 2 : 1, failed: 0, listed: 4, reloads: 0 };
      },
      finishGettyWebFn: async () => ({
        ok: true, batchId: "68565609", accepted: [], completed: true,
        completion: { clicked: true, label: "SUBMIT", confirmed: true }, metadata: [],
      }),
      closeGettyWebFn: async () => undefined,
    });
    await vi.advanceTimersByTimeAsync(6000);
    release!();
    await run;
    // The bar verifies the cards turning "Ready to submit" — 1 of 4, then 2 of 4 —
    // and says how many are still not ready instead of counting the arrival twice.
    expect(steps.some((step) => step.done === 1 && step.label.includes("1 of 4 file(s) ready to submit, 3 not ready yet"))).toBe(true);
    expect(steps.some((step) => step.done === 2 && step.label.includes("2 of 4 file(s) ready to submit, 2 not ready yet"))).toBe(true);
    expect(steps.some((step) => step.phase === "verifying")).toBe(true);
    // And the misses before the helper's session did not stop the watching.
    expect(polls).toBeGreaterThan(3);
  });

  it("keeps watching a batch that reports done, because the next batch follows", async () => {
    // Stopping at the first "done" is what froze the panel after batch 1: the
    // helper reports "done" at the end of every batch, and the run then starts
    // the next one. Only the run's own stop() may end the watch.
    vi.useFakeTimers();
    const seen: Array<{ settled: number; batch?: number }> = [];
    let calls = 0;
    const stop = watchGettyProgress(
      { bridgeUrl: "http://127.0.0.1:47391", sessionKey: "run-7", targetName: "Getty" },
      (progress) => seen.push({ settled: settledFiles(progress), batch: progress.batch }),
      async () => {
        calls += 1;
        if (calls <= 3) return null;
        if (calls <= 6) return { phase: "done", batch: 1, total: 4, uploaded: 4, ready: 2, failed: 1, listed: 4, reloads: 1 };
        return { phase: "uploading", batch: 2, total: 4, uploaded: 1, failed: 0, listed: 1, reloads: 0 };
      },
    );
    await vi.advanceTimersByTimeAsync(8000);
    stop();
    // The batch-1 readings kept coming, and batch 2's own reading arrived too.
    expect(seen.filter((reading) => reading.batch === 1)).toHaveLength(3);
    expect(seen.at(-1)).toEqual({ settled: 1, batch: 2 });
    expect(calls).toBeGreaterThan(6);
  });

  it("stops watching when the run is over, with no timer left behind", async () => {
    vi.useFakeTimers();
    let calls = 0;
    const stop = watchGettyProgress(
      { bridgeUrl: "http://127.0.0.1:47391", sessionKey: "run-7", targetName: "Getty" },
      () => undefined,
      async () => { calls += 1; return null; },
    );
    await vi.advanceTimersByTimeAsync(2500);
    stop();
    const after = calls;
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toBe(after);
    expect(after).toBeGreaterThan(1);
  });

  it("keeps the icons Getty listed and names the one it did not, before submitting once", async () => {
    const root = new FakeDir("ws");
    addExported(root, "icon-1", "a", "star_01", { jpg: true, eps: true });
    addExported(root, "icon-2", "b", "moon_02", { jpg: true, eps: true });
    const found = await discoverExportedItems(root);
    let finishes = 0;
    const summary = await executeStockUploadBatch(planFor(found.items), {
      root,
      bridgeUrl: "http://127.0.0.1:47391",
      signal: new AbortController().signal,
      loadCreds: async () => ({ username: "contributor@example.com", password: "GettyPass!42" }),
      // Getty listed the first pair only: the second icon must not be called uploaded.
      gettyWebUploadFn: async () => ({
        ok: true, batchId: "68565609", accepted: ["star_01.jpg", "star_01.eps"],
        completed: false, completion: null, metadata: [],
      }),
      finishGettyWebFn: async () => {
        finishes += 1;
        return {
          ok: true, batchId: "68565609", accepted: [], completed: true,
          completion: { clicked: true, label: "SUBMIT", confirmed: true }, metadata: [],
        };
      },
      closeGettyWebFn: async () => undefined,
    });
    expect(summary).toMatchObject({ uploadedFiles: 2, failedFiles: 2 });
    expect(summary.lastError).toContain('"Ready to submit" icon for moon_02');
    expect(finishes).toBe(1);
  });

  it("never counts a file Getty received but never validated as uploaded", async () => {
    // The user's batch: every file arrived, two cards kept not_ready_to_submit.
    // Arrival is not an upload, so those icons fail and name the reason.
    const root = new FakeDir("ws");
    addExported(root, "icon-1", "a", "star_01", { jpg: true, eps: true });
    addExported(root, "icon-2", "b", "icon-map-pin_6_03_v4", { jpg: true, eps: true });
    const found = await discoverExportedItems(root);
    const summary = await executeStockUploadBatch(planFor(found.items), {
      root,
      bridgeUrl: "http://127.0.0.1:47391",
      signal: new AbortController().signal,
      loadCreds: async () => ({ username: "contributor@example.com", password: "GettyPass!42" }),
      gettyWebUploadFn: async () => ({
        ok: true, batchId: "68565609",
        accepted: ["star_01.jpg", "star_01.eps"], notReady: ["icon-map-pin_6_03_v4"],
        completed: false, completion: null, metadata: [],
      }),
      finishGettyWebFn: async () => ({
        ok: false, code: "timeout",
        reason: 'Getty does not show its "Ready to submit" icon for 1 file(s) (icon-map-pin_6_03_v4) — the upload is not complete',
      }),
      closeGettyWebFn: async () => undefined,
    });
    expect(summary).toMatchObject({ uploadedFiles: 2, failedFiles: 2 });
    expect(summary.lastError).toContain('"Ready to submit" icon for icon-map-pin_6_03_v4');
  });

  it("a not-ready card outranks its thumbnail: uploaded but missing metadata goes back in the queue (2026-11-12)", async () => {
    // Getty drew the card (it is in `accepted`) but never validated it — an empty
    // Description. It is not an upload: it is retried in a later batch.
    const root = new FakeDir("ws");
    addExported(root, "icon-1", "a", "star_01", { jpg: true, eps: true });
    addExported(root, "icon-2", "b", "moon_02", { jpg: true, eps: true });
    const found = await discoverExportedItems(root);
    const sent: string[][] = [];
    const summary = await executeStockUploadBatch(planFor(found.items), {
      root,
      bridgeUrl: "http://127.0.0.1:47391",
      signal: new AbortController().signal,
      loadCreds: async () => ({ username: "contributor@example.com", password: "GettyPass!42" }),
      gettyWebUploadFn: async (input) => {
        sent.push(input.icons.map((icon) => icon.files[0].name));
        return {
          ok: false, code: "timeout", reason: "not ready",
          accepted: ["star_01.jpg", "star_01.eps", "moon_02.jpg", "moon_02.eps"], notReady: ["moon_02"],
        };
      },
      finishGettyWebFn: async () => ({ ok: true, batchId: "b", accepted: [], completed: true, completion: null, metadata: [] }),
      closeGettyWebFn: async () => undefined,
    });
    expect(sent[1]?.some((name) => name.startsWith("moon_02"))).toBe(true); // re-sent in the retry batch
    expect(summary.failedFiles).toBe(2);
    expect(summary.lastError).toContain("moon_02");
  });

  it("never marks a pair Getty answered with Upload failed as uploaded", async () => {
    const root = new FakeDir("ws");
    addExported(root, "icon-1", "a", "star_01", { jpg: true, eps: true });
    addExported(root, "icon-2", "b", "icon-megaphone_5_01", { jpg: true, eps: true });
    const found = await discoverExportedItems(root);
    const badges: string[] = [];
    const summary = await executeStockUploadBatch(planFor(found.items), {
      root,
      bridgeUrl: "http://127.0.0.1:47391",
      signal: new AbortController().signal,
      loadCreds: async () => ({ username: "contributor@example.com", password: "GettyPass!42" }),
      gettyWebUploadFn: async () => ({
        ok: true, batchId: "2302569283", accepted: ["star_01.jpg", "star_01.eps"],
        failed: [{ name: "icon-megaphone_5_01.eps", id: "FSPID51446" }],
        completed: false, completion: null, metadata: [],
      }),
      finishGettyWebFn: async () => ({
        ok: false, code: "page",
        reason: 'Getty reports "Upload failed" for 1 of 2 contribution(s) — remove or re-upload them, then finish the batch',
      }),
      closeGettyWebFn: async () => undefined,
    });
    expect(summary).toMatchObject({ uploadedFiles: 2, failedFiles: 2 });
    expect(summary.lastError).toContain("Upload failed");
    badges.push(summary.lastError ?? "");
    // The rejected pair is named with Getty's own id, never called uploaded.
    expect(badges.join(" ")).toContain("FSPID51446");
    // And the row store agrees: that icon is failed, only the good one is uploaded.
    const history = getStockHistory();
    const statuses = Object.values(history).flatMap((byTarget) => Object.entries(byTarget));
    const byStatus = (want: string) => statuses.filter(([, entry]) => entry.status === want).length;
    expect(byStatus("uploaded")).toBe(1);
    expect(byStatus("failed")).toBe(1);
  });

  it("reports an un-submitted batch when the finish call completes nothing", async () => {
    const root = new FakeDir("ws");
    addExported(root, "icon-1", "a", "star_01", { jpg: true, eps: false });
    const found = await discoverExportedItems(root);
    const summary = await executeStockUploadBatch(planFor(found.items, { raster: true, svg: false, eps: false, zip: false }), {
      root,
      bridgeUrl: "http://127.0.0.1:47391",
      signal: new AbortController().signal,
      loadCreds: async () => ({ username: "contributor@example.com", password: "GettyPass!42" }),
      gettyWebUploadFn: async () => ({
        ok: true, batchId: "68445204", accepted: ["star_01.jpg"],
        completed: false, completion: null, metadata: [],
      }),
      finishGettyWebFn: async () => ({
        ok: true, batchId: "68445204", accepted: [], completed: false, completion: null, metadata: [],
      }),
      closeGettyWebFn: async () => undefined,
    });
    expect(summary.failedFiles).toBe(0);
    expect(summary.uploadedFiles).toBe(1);
    expect(summary.lastError).toContain("not completed");
  });

  it("counts a batch that only needed its icons ready as finished, not unfinished", async () => {
    // The captured batch page offers no Complete control; every card showing
    // Getty's "Ready to submit" icon is the finished state, so the run ends at
    // info level instead of reporting an error on a job that was done.
    const root = new FakeDir("ws");
    addExported(root, "icon-1", "a", "star_01", { jpg: true, eps: false });
    const found = await discoverExportedItems(root);
    const seen: string[] = [];
    const summary = await executeStockUploadBatch(planFor(found.items, { raster: true, svg: false, eps: false, zip: false }), {
      root,
      bridgeUrl: "http://127.0.0.1:47391",
      signal: new AbortController().signal,
      loadCreds: async () => ({ username: "contributor@example.com", password: "GettyPass!42" }),
      gettyWebUploadFn: async () => ({
        ok: true, batchId: "68445204", accepted: ["star_01.jpg"], completed: false, ready: true,
        completion: null, metadata: [],
      }),
      finishGettyWebFn: async () => ({
        ok: true, batchId: "68445204", accepted: [], completed: false, ready: true, completion: null, metadata: [],
      }),
      closeGettyWebFn: async () => undefined,
      logFn: (spec) => seen.push(`${spec.action}:${spec.detail}:${spec.level}`),
    });
    expect(summary.uploadedFiles).toBe(1);
    expect(summary.failedFiles).toBe(0);
    // Nothing to complain about: the files are ready to submit.
    expect(summary.lastError).toBeNull();
    expect(seen.some((line) => line.startsWith("batch-ready:"))).toBe(true);
    expect(seen.some((line) => /run-finished:1 file\(s\) uploaded, 0 failed:info/.test(line))).toBe(true);
  });

  it("keeps the helper's own reason when the batch cannot be submitted", async () => {
    const root = new FakeDir("ws");
    addExported(root, "icon-1", "a", "star_01", { jpg: true, eps: false });
    const found = await discoverExportedItems(root);
    const summary = await executeStockUploadBatch(planFor(found.items, { raster: true, svg: false, eps: false, zip: false }), {
      root,
      bridgeUrl: "http://127.0.0.1:47391",
      signal: new AbortController().signal,
      loadCreds: async () => ({ username: "contributor@example.com", password: "GettyPass!42" }),
      gettyWebUploadFn: async () => ({
        ok: true, batchId: "1", accepted: ["star_01.jpg"], completed: false, completion: null, metadata: [],
      }),
      finishGettyWebFn: async () => ({
        ok: false, code: "timeout",
        reason: "Getty lists 1 of 2 contribution(s) — not completing the batch",
      }),
      closeGettyWebFn: async () => undefined,
    });
    expect(summary.uploadedFiles).toBe(1);
    expect(summary.lastError).toContain("1 of 2 contribution(s)");
  });

  it("does not submit an empty batch when every icon failed", async () => {
    const root = new FakeDir("ws");
    addExported(root, "icon-1", "a", "star_01", { jpg: true, eps: false });
    const found = await discoverExportedItems(root);
    let finishes = 0;
    const summary = await executeStockUploadBatch(planFor(found.items, { raster: true, svg: false, eps: false, zip: false }), {
      root,
      bridgeUrl: "http://127.0.0.1:47391",
      signal: new AbortController().signal,
      loadCreds: async () => ({ username: "contributor@example.com", password: "GettyPass!42" }),
      gettyWebUploadFn: async () => ({ ok: false, code: "page", reason: "no uploader" }),
      finishGettyWebFn: async () => { finishes += 1; return { ok: true, batchId: null, accepted: [], completed: true, completion: null, metadata: [] }; },
      closeGettyWebFn: async () => undefined,
    });
    expect(summary.failedFiles).toBe(1);
    expect(finishes).toBe(0);
  });

  it("refuses a PNG-only plan before any browser upload is attempted", async () => {
    const root = new FakeDir("ws");
    addExported(root, "icon-1", "a", "star_01", { jpg: false, eps: true });
    const found = await discoverExportedItems(root);
    const plan = planFor(found.items, { raster: true, svg: false, eps: true, zip: false });
    let calls = 0;
    const summary = await executeStockUploadBatch(plan, {
      root,
      bridgeUrl: "http://127.0.0.1:47391",
      signal: new AbortController().signal,
      loadCreds: async () => ({ username: "contributor@example.com", password: "GettyPass!42" }),
      gettyWebUploadFn: async () => { calls += 1; return { ok: true, batchId: null, accepted: [], completed: false, completion: null, metadata: [] }; },
      closeGettyWebFn: async () => undefined,
    });
    expect(calls).toBe(0);
    expect(summary.uploadedFiles).toBe(0);
    expect(plan.preflightErrors[0]).toMatch(/would miss the JPG of 1 row/);
  });

  it("refuses an icon whose EPS is gone when it is to be sent instead of uploading half a pair", async () => {
    const root = new FakeDir("ws");
    addExported(root, "icon-1", "a", "star_01", { jpg: true, eps: true });
    const found = await discoverExportedItems(root);
    ((root.children.get("a") as FakeDir).children.get("export") as FakeDir).children.delete("star_01.eps"); // after the scan
    let calls = 0;
    const summary = await executeStockUploadBatch(planFor(found.items), {
      root,
      bridgeUrl: "http://127.0.0.1:47391",
      signal: new AbortController().signal,
      loadCreds: async () => ({ username: "contributor@example.com", password: "GettyPass!42" }),
      gettyWebUploadFn: async () => { calls += 1; return { ok: true, batchId: null, accepted: [], completed: false, completion: null, metadata: [] }; },
      closeGettyWebFn: async () => undefined,
    });
    expect(calls).toBe(0);
    expect(summary.failedFiles).toBe(2);
    expect(summary.lastError).toContain("could not be read");
  });

  it("reports missing credentials without contacting the helper", async () => {
    const root = new FakeDir("ws");
    addExported(root, "icon-1", "a", "star_01", { jpg: true, eps: false });
    const found = await discoverExportedItems(root);
    let calls = 0;
    const summary = await executeStockUploadBatch(planFor(found.items, { raster: true, svg: false, eps: false, zip: false }), {
      root,
      bridgeUrl: "http://127.0.0.1:47391",
      signal: new AbortController().signal,
      loadCreds: async () => null,
      gettyWebUploadFn: async () => { calls += 1; return { ok: true, batchId: null, accepted: [], completed: false, completion: null, metadata: [] }; },
    });
    expect(calls).toBe(0);
    expect(summary.failedFiles).toBe(1);
    expect(summary.lastError).toContain("No saved credentials");
  });
});

// A selection bigger than one batch: Getty takes 100 uploads per batch, so the
// run becomes several batches — each completed before the next is created — and
// an icon Getty did not take gets exactly one retry before it is called failed.
describe("Getty web batches above the cap", () => {
  function addIcons(root: FakeDir, count: number, eps = true): void {
    for (let i = 1; i <= count; i += 1) addExported(root, `icon-${i}`, `d${i}`, `stem_${i}`, { jpg: true, eps });
  }

  const accepted = (input: GettyWebUploadInput) => input.icons.flatMap((icon) => icon.files.map((f) => f.name));
  const doneBatch = { ok: true as const, batchId: "b", accepted: [], completed: true, completion: null, metadata: [] };

  async function runWith(
    config: { count: number; eps?: boolean; cap: number; notes?: string[] },
    upload: (input: GettyWebUploadInput, call: number) => Promise<unknown>,
    finish: (call: number) => Promise<unknown>,
  ) {
    const root = new FakeDir("ws");
    addIcons(root, config.count, config.eps ?? true);
    const found = await discoverExportedItems(root);
    const sent: GettyWebUploadInput[] = [];
    const sentAt: string[] = [];
    let uploads = 0;
    let finishes = 0;
    const summary = await executeStockUploadBatch(planFor(found.items), {
      root,
      bridgeUrl: "http://127.0.0.1:47391",
      signal: new AbortController().signal,
      loadCreds: async () => ({ username: "contributor@example.com", password: "GettyPass!42" }),
      gettyWebMaxIcons: config.cap,
      logFn: (spec) => config.notes?.push(String(spec.detail ?? "")),
      gettyWebUploadFn: async (input) => {
        uploads += 1;
        sent.push(input);
        sentAt.push(`upload:${uploads}`);
        return await upload(input, uploads) as never;
      },
      finishGettyWebFn: async () => {
        finishes += 1;
        sentAt.push(`finish:${finishes}`);
        return await finish(finishes) as never;
      },
      closeGettyWebFn: async () => undefined,
    });
    return { summary, sent, sentAt, root, found };
  }

  it("sends one batch at a time and completes each before the next is created", async () => {
    let batchNo = 0;
    const { summary, sent, sentAt } = await runWith({ count: 5, cap: 2 }, async (input) => {
      batchNo += 1;
      return {
        ok: true, batchId: `b${batchNo}`, accepted: accepted(input), completed: false, completion: null, metadata: [],
      };
    }, async () => doneBatch);

    // 5 icons at 2 per batch: 2 + 2 + 1, never 101-style overflow.
    expect(sent.map((input) => input.icons.length)).toEqual([2, 2, 1]);
    expect(sent[0].batchName).toContain("1/3 (2 icons)");
    expect(sent[1].batchName).toContain("2/3 (2 icons)");
    expect(sent[2].batchName).toContain("3/3 (1 icon)");
    // Each request asks for its own batch, and all of them share one session.
    expect(sent.every((input) => input.newBatch === true)).toBe(true);
    expect(new Set(sent.map((input) => input.sessionKey)).size).toBe(1);
    // upload → finish → upload → finish …: a batch is closed before the next starts.
    expect(sentAt).toEqual(["upload:1", "finish:1", "upload:2", "finish:2", "upload:3", "finish:3"]);
    expect(summary).toMatchObject({ uploadedFiles: 10, failedFiles: 0, reuploadIcons: 0, lastError: null });
  });

  it("cuts a batch early when its files would outgrow one helper request", async () => {
    // Each icon here is 30 bytes (14 JPEG + 16 EPS); a 60-byte request budget is
    // the same shape as the real one: 209 big pairs must not travel in one body.
    const root = new FakeDir("ws");
    addIcons(root, 5, true);
    const found = await discoverExportedItems(root);
    const sent: GettyWebUploadInput[] = [];
    const summary = await executeStockUploadBatch(planFor(found.items), {
      root,
      bridgeUrl: "http://127.0.0.1:47391",
      signal: new AbortController().signal,
      loadCreds: async () => ({ username: "contributor@example.com", password: "GettyPass!42" }),
      gettyWebMaxIcons: 100,
      gettyWebMaxBytes: 60,
      gettyWebUploadFn: async (input) => {
        sent.push(input);
        return { ok: true, batchId: "b", accepted: accepted(input), completed: false, completion: null, metadata: [] } as never;
      },
      finishGettyWebFn: async () => doneBatch as never,
      closeGettyWebFn: async () => undefined,
    });
    expect(sent.map((input) => input.icons.length)).toEqual([2, 2, 1]);
    expect(sent.every((input) => input.icons.flatMap((icon) => icon.files).length <= 4)).toBe(true);
    expect(summary).toMatchObject({ uploadedFiles: 10, failedFiles: 0 });
  });

  it("sends a batch the helper never answered again in halves", async () => {
    // Nothing was received, so nothing is lost: a dropped request is retried as
    // two smaller ones instead of failing every icon in it.
    const { summary, sent, sentAt } = await runWith({ count: 4, cap: 4 }, async (input, call) => {
      if (call === 1) return { ok: false, code: "helper-down", reason: "the local helper did not answer" };
      return { ok: true, batchId: `b${call}`, accepted: accepted(input), completed: false, completion: null, metadata: [] };
    }, async () => doneBatch);
    expect(sent.map((input) => input.icons.length)).toEqual([4, 2, 2]);
    // The dropped request is never "completed": no finish for a batch Getty lacks.
    expect(sentAt).toEqual(["upload:1", "upload:2", "finish:1", "upload:3", "finish:2"]);
    expect(summary).toMatchObject({ uploadedFiles: 8, failedFiles: 0 });
  });

  it("sends a batch the helper refused as too large again in halves", async () => {
    // A 413/431 answer carried nothing either, so the same icons over two smaller
    // requests is what fits — no icon is lost to the size of one body.
    const notes: string[] = [];
    const { summary, sent } = await runWith({ count: 4, cap: 4, notes }, async (input, call) => {
      if (call === 1) return { ok: false, code: "too-large", reason: "the local helper answered HTTP 413" };
      return { ok: true, batchId: `b${call}`, accepted: accepted(input), completed: false, completion: null, metadata: [] };
    }, async () => doneBatch);
    expect(sent.map((input) => input.icons.length)).toEqual([4, 2, 2]);
    expect(summary).toMatchObject({ uploadedFiles: 8, failedFiles: 0, lastError: null });
    // The split is logged, so a big batch never looks like a silent stall.
    expect(notes.some((note) => /smaller/i.test(note))).toBe(true);
  });

  it("retries a rejected icon inside the last batch, which still had room", async () => {
    const { summary, sent } = await runWith({ count: 5, cap: 2 }, async (input, call) => {
      if (call === 1) {
        // Getty took the first pair and rejected the second.
        return {
          ok: true, batchId: "b1", accepted: ["stem_1.jpg", "stem_1.eps"],
          failed: [{ name: "stem_2.eps", id: "FSPID1" }], completed: false, completion: null, metadata: [],
        };
      }
      return { ok: true, batchId: "b2", accepted: accepted(input), completed: false, completion: null, metadata: [] };
    }, async () => doneBatch);

    // Batch 3 held one icon, so the rejected one rides along instead of needing
    // a batch of its own — the user's "later / last batch".
    expect(sent.map((input) => input.icons.length)).toEqual([2, 2, 2]);
    expect(sent[2].icons.map((icon) => icon.files[0].name)).toEqual(["stem_5.jpg", "stem_2.jpg"]);
    expect(sent[2].batchName).toContain("3/3");
    expect(summary).toMatchObject({ uploadedFiles: 10, failedFiles: 0, reuploadIcons: 0 });
    // The retried icon is uploaded, never first called failed.
    const statuses = Object.values(getStockHistory()).flatMap((byTarget) => Object.values(byTarget));
    expect(statuses.filter((entry) => entry.status === "uploaded")).toHaveLength(5);
    expect(statuses.filter((entry) => entry.status === "failed")).toHaveLength(0);
  });

  it("gives the re-upload list a retry batch of its own when no batch has room", async () => {
    const { summary, sent } = await runWith({ count: 4, cap: 2 }, async (input, call) => {
      if (call === 1) {
        return {
          ok: true, batchId: "b1", accepted: ["stem_1.jpg", "stem_1.eps"],
          failed: [{ name: "stem_2.eps", id: "FSPID2" }], completed: false, completion: null, metadata: [],
        };
      }
      return { ok: true, batchId: "b2", accepted: accepted(input), completed: false, completion: null, metadata: [] };
    }, async () => doneBatch);

    expect(sent.map((input) => input.icons.length)).toEqual([2, 2, 1]);
    expect(sent[2].batchName).toContain("retry 1/1 (1 icon)");
    expect(sent[2].icons[0].files[0].name).toBe("stem_2.jpg");
    expect(summary).toMatchObject({ uploadedFiles: 8, failedFiles: 0, reuploadIcons: 0 });
  });

  it("never sends an icon a third time: twice and it is on the re-upload list", async () => {
    const { summary, sent } = await runWith({ count: 3, cap: 2 }, async (input, call) => {
      if (call === 1) {
        return {
          ok: true, batchId: "b1", accepted: ["stem_1.jpg", "stem_1.eps"],
          failed: [{ name: "stem_2.eps", id: "FSPID3" }], completed: false, completion: null, metadata: [],
        };
      }
      const names = accepted(input);
      return {
        ok: true, batchId: "b2", accepted: names.filter((name) => !name.startsWith("stem_2")),
        failed: [{ name: "stem_2.eps", id: "FSPID3" }], completed: false, completion: null, metadata: [],
      };
    }, async () => doneBatch);

    const attemptsOfStem2 = sent.filter((input) => input.icons.some((icon) => icon.files[0].name === "stem_2.jpg"));
    expect(attemptsOfStem2).toHaveLength(2);
    expect(summary.reuploadIcons).toBe(1);
    expect(summary.uploadedFiles).toBe(4);
    expect(summary.lastError).toContain("Upload failed");
    expect(summary.lastError).toContain("FSPID3");
    // The row store agrees: exactly the rejected icon is failed.
    const statuses = Object.values(getStockHistory()).flatMap((byTarget) => Object.values(byTarget));
    expect(statuses.filter((entry) => entry.status === "failed")).toHaveLength(1);
  });

  it("stops the run when Getty signs the browser out, naming what was left", async () => {
    const { summary, sent, sentAt } = await runWith({ count: 4, cap: 2 }, async () => ({
      ok: false, code: "auth", reason: "Getty signed the browser out during the upload",
    }), async () => doneBatch);

    // A sign-out cannot be fixed by another batch, so batch 2 is never created.
    expect(sent).toHaveLength(1);
    expect(sentAt).toEqual(["upload:1"]);
    expect(summary.uploadedFiles).toBe(0);
    expect(summary.failedFiles).toBe(8);
    expect(summary.reuploadIcons).toBe(4);
    expect(summary.lastError).toContain("signed the browser out");
  });

  it("stops at the batch boundary when the run is cancelled", async () => {
    const root = new FakeDir("ws");
    addIcons(root, 4);
    const found = await discoverExportedItems(root);
    const controller = new AbortController();
    const sent: GettyWebUploadInput[] = [];
    const summary = await executeStockUploadBatch(planFor(found.items), {
      root,
      bridgeUrl: "http://127.0.0.1:47391",
      signal: controller.signal,
      loadCreds: async () => ({ username: "contributor@example.com", password: "GettyPass!42" }),
      gettyWebMaxIcons: 2,
      gettyWebUploadFn: async (input) => {
        sent.push(input);
        controller.abort();
        return { ok: true, batchId: "b1", accepted: accepted(input), completed: false, completion: null, metadata: [] };
      },
      finishGettyWebFn: async () => doneBatch,
      closeGettyWebFn: async () => undefined,
    });
    // The batch in flight is finished (its files are up), the next one never starts.
    expect(sent).toHaveLength(1);
    expect(summary.cancelled).toBe(true);
    expect(summary.uploadedFiles).toBe(4);
    expect(summary.failedFiles).toBe(4);
  });

  it("names the batch in the live progress line", () => {
    const base = { phase: "uploading", total: 4, uploaded: 2, failed: 0, listed: 2, reloads: 0 };
    expect(progressLabel(base, "Getty Images (web upload)", "batch 2/3"))
      .toBe("Getty Images (web upload): batch 2/3 · 2 of 4 file(s) uploaded");
    expect(progressLabel(base, "Getty Images (web upload)"))
      .toBe("Getty Images (web upload): 2 of 4 file(s) uploaded");
  });
});
