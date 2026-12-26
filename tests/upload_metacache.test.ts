// upload_metacache.test.ts — CP-15 (merge-report §9): the accepted-metadata
// cache. An answer the model already produced for one source fingerprint must
// survive a reload, must never be served for changed artwork, must never grow
// without limit, and a corrupt payload must cost one ignored load (RULE 13).
// RULE 8: the cache is exercised through its real readers — the row assembly
// reads it, so the assertions are about the row the user sees.
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  META_CACHE_KEY, META_CACHE_LIMIT, META_CACHE_VERSION, cachedMeta, loadMetaCache,
  needsModelCall, parseMetaCache, rememberMeta, restoredMeta, saveMetaCache,
} from "../src/upload/metacache";
import { MANDATORY_TAGS, validateMetadata, type IconMetadata } from "../src/lib/upload/meta";
import { EMPTY_META } from "../src/upload/types";
import { metaFromRecord } from "../src/upload/rowmodel";
import { metadataBlock, newExportRecord } from "../src/lib/upload/export";
import { DEFAULT_UPLOAD_SETTINGS } from "../src/lib/upload/settings";

const TAGS = [...MANDATORY_TAGS, "speed", "growth", "chart", "arrow", "up", "business", "finance",
  "analytics", "data", "trend", "increase", "graph", "statistics", "report", "dashboard", "money",
  "coin", "dollar", "euro", "yen", "currency", "cash", "payment", "wallet", "bank", "investment",
  "profit", "success", "target", "goal", "idea", "creative", "design"];

const META: IconMetadata = {
  title: "Minimal line icon of growth and speed",
  description: "Clean line icon showing growth and rising business trends",
  tags: TAGS,
  name: "growth",
};

const HASH = "sha256:1111111111111111111111111111111111111111111111111111111111111111";

beforeEach(() => {
  localStorage.clear();
});

describe("the stored shape", () => {
  it("accepts a well-formed payload and drops every junk entry", () => {
    const parsed = parseMetaCache({
      v: META_CACHE_VERSION,
      cache: {
        [HASH]: { state: "accepted", meta: META },
        "sha256:bad-state": { state: "sideways", meta: META },
        "sha256:bad-meta": { state: "generated", meta: { title: 1, description: "", tags: [] } },
        "sha256:no-tags": { state: "generated", meta: { title: "t", description: "d", tags: "nope" } },
      },
    });
    expect(Object.keys(parsed)).toEqual([HASH]);
  });

  it("a payload from another version, or a non-object, loads as empty (RULE 13)", () => {
    expect(parseMetaCache({ v: 99, cache: { [HASH]: { state: "accepted", meta: META } } })).toEqual({});
    expect(parseMetaCache(null)).toEqual({});
    expect(parseMetaCache("junk")).toEqual({});
  });

  it("a corrupt stored payload never throws and never loads", () => {
    localStorage.setItem(META_CACHE_KEY, "{ not json");
    expect(loadMetaCache()).toEqual({});
    expect(cachedMeta(HASH)).toBeNull();
    expect(cachedMeta(null)).toBeNull();
  });
});

describe("write, read and the bound", () => {
  it("remembers one answer under its fingerprint and reads it back", () => {
    rememberMeta(HASH, { state: "accepted", meta: META });
    expect(cachedMeta(HASH)).toEqual({ state: "accepted", meta: META });
    expect(cachedMeta("sha256:other")).toBeNull();
  });

  it("an empty fingerprint writes nothing (a row whose source could not be read)", () => {
    expect(rememberMeta("", { state: "accepted", meta: META })).toEqual({});
    expect(loadMetaCache()).toEqual({});
  });

  it("never grows past the limit: the OLDEST entries go first", () => {
    const cache: Record<string, { state: "generated"; meta: IconMetadata }> = {};
    for (let i = 0; i < META_CACHE_LIMIT + 5; i++) cache[`sha256:${i}`] = { state: "generated", meta: META };
    saveMetaCache(cache);
    const stored = loadMetaCache();
    expect(Object.keys(stored)).toHaveLength(META_CACHE_LIMIT);
    expect(stored["sha256:0"]).toBeUndefined();
    expect(stored[`sha256:${META_CACHE_LIMIT + 4}`]).toBeDefined();
  });
});

describe("what the row opens with", () => {
  it("an accepted answer comes back accepted; a generated one comes back unaccepted", () => {
    expect(restoredMeta({ state: "accepted", meta: META }).state).toBe("accepted");
    // 2026-11-08: a remembered answer with a field empty is NOT accepted, whatever it was stored as
    const noName = restoredMeta({ state: "accepted", meta: { ...META, name: undefined } });
    expect(noName.state).toBe("invalid");
    expect(noName.validation?.errors).toContain("Icon Name is empty — one word of at most 9 characters is required");
    expect(noName.detail).toContain("no longer passes the policy");
    expect(restoredMeta({ state: "generated", meta: META }).state).toBe("generated");
    expect(restoredMeta({ state: "accepted", meta: META }).metadata).toEqual(META);
  });

  it("an answer that no longer passes the policy comes back invalid, never exportable", () => {
    const stale = { ...META, tags: META.tags.slice(0, 3) };
    const restored = restoredMeta({ state: "accepted", meta: stale });
    expect(restored.state).toBe("invalid");
    expect(restored.detail).toContain("no longer passes the policy");
    expect(validateMetadata(restored.metadata as IconMetadata).ok).toBe(false);
  });

  it("an entry remembered with a trailing period comes back clean in both fields — both sentences kept (2026-10-08)", () => {
    const restored = restoredMeta({ state: "accepted", meta: { ...META, title: `${META.title}. Icon of charity and community.`, description: `${META.description}. Second sentence.` } });
    expect(restored.metadata?.title).toBe(`${META.title}. Icon of charity and community`);
    expect(restored.metadata?.description).toBe(`${META.description}. Second sentence`);
    expect(restored.state).toBe("accepted");
  });

  it("no entry is the empty state", () => {
    expect(restoredMeta(null)).toEqual(EMPTY_META);
  });

  it("a restored answer needs no model call; an empty one does (the CP-10 count reads this)", () => {
    expect(needsModelCall(restoredMeta({ state: "accepted", meta: META }))).toBe(false);
    expect(needsModelCall(restoredMeta({ state: "generated", meta: META }))).toBe(false);
    expect(needsModelCall(EMPTY_META)).toBe(true);
    expect(needsModelCall({ ...EMPTY_META, state: "interrupted" })).toBe(true);
    expect(needsModelCall({ ...EMPTY_META, state: "invalid", metadata: META })).toBe(true);
  });
});

describe("an already exported package with an empty Icon Name (2026-11-08)", () => {
  const record = (meta: IconMetadata) => {
    const rec = newExportRecord({
      pair: { id: "p", base: "b", suffix: "", dir: "d" },
      source: { svgPath: "d/b.svg", version: 1, approval: "approved", fingerprint: "f" },
      settings: { defaults: DEFAULT_UPLOAD_SETTINGS, overrides: {}, effective: DEFAULT_UPLOAD_SETTINGS, fingerprint: "s" },
      svgo: { enabled: false, version: "", config: "", beforeBytes: 0, afterBytes: 0, beforeHash: "", afterHash: "" },
      epsEnabled: false,
    });
    rec.metadata = metadataBlock(meta, {
      prompt: "p", provider: "Gemini", model: "m", requestId: null, usage: { input: null, output: null, total: null },
      fingerprint: "f", validation: { ok: true, errors: [], warnings: [] },
    });
    return rec;
  };

  it("keeps its accepted state (a non-accepted row would re-export WITHOUT its metadata) but warns about the empty field", () => {
    const state = metaFromRecord(record({ ...META, name: undefined }), false);
    expect(state.state).toBe("accepted");
    expect(state.validation?.ok).toBe(true);
    expect(state.validation?.warnings).toContain("Icon Name is empty — one word of at most 9 characters is required");
  });

  it("a package that has its Icon Name shows no warning", () => {
    expect(metaFromRecord(record(META), false).validation?.warnings).toEqual([]);
  });
});

describe("many rows ask at once (2026-12-26: 870 rows parsed the whole cache 870 times, 2.8 s)", () => {
  it("parses the saved cache once, and again only after it changed", () => {
    rememberMeta("sha256:a", { state: "accepted", meta: META });
    const parse = vi.spyOn(JSON, "parse");
    for (let i = 0; i < 100; i++) expect(cachedMeta("sha256:a")?.meta.title).toBe(META.title);
    expect(parse.mock.calls.length).toBeLessThanOrEqual(1);
    rememberMeta("sha256:b", { state: "accepted", meta: { ...META, title: "Another" } });
    expect(cachedMeta("sha256:b")?.meta.title).toBe("Another");
    localStorage.removeItem(META_CACHE_KEY); // the storage speaks, not the memory
    expect(cachedMeta("sha256:a")).toBeNull();
    parse.mockRestore();
  });
});
