// exportargs.ts — what one row's export run is given (split out of exportactions.ts 2026-12-25): its settings, the text
// it may embed and the text it only saves. The export and 🗄 Save to DB (dbsave.ts) make the same files from it.
import type { DirHandleLike } from "../lib/fs";
import { rowSettings } from "../lib/upload/decorations";
import type { ConverterDeps } from "../lib/upload/epsconv/types";
import { PROVIDER_NAME } from "../lib/upload/gemini";
import { validateUploadMetadata, type IconMetadata } from "../lib/upload/meta";
import type { UploadCtx } from "./actions";
import { loadBridgeConfig } from "./configstore";
import type { SavedMetadata } from "./recorddraft";
import type { ExportRunArgs } from "./runexport";
import type { UploadMetaState, UploadRow } from "./types";
import { getUploadName } from "./uploadnamestore";

/** The helper's URL from the device config + the browser's own fetch (2026-10-09). */
export function browserConverterDeps(): ConverterDeps {
  return { bridgeUrl: loadBridgeConfig().url, fetch: (url: string, init?: RequestInit) => globalThis.fetch(url, init) };
}

/** What of the tab goes into a row's files: also read from the store alone, when no tab was opened (filesupdate.ts). */
export interface ExportSource { m: Pick<UploadCtx["m"], "defaults" | "overrides" | "applied" | "prompt" | "gemini"> }

/** `freshMeta`: text this task has and React has not rendered yet; else the row's own. */
export function exportArgsOf(c: ExportSource, row: Pick<UploadRow, "source" | "meta" | "record">, run: { root: DirHandleLike; signal: AbortSignal; freshMeta?: UploadMetaState }): ExportRunArgs {
  const id = row.source.id, now = run.freshMeta ?? row.meta, meta = acceptedOf(now);
  return {
    root: run.root, row: row.source,
    settings: rowSettings(c.m.defaults, id, c.m.overrides, c.m.applied),
    defaults: c.m.defaults, overrides: c.m.overrides[id] ?? {},
    metadata: meta === null ? null : meta.metadata,
    metadataInfo: metadataInfoOf(c, meta),
    savedMetadata: meta === null ? savedDraftOf(c, now) : null,
    record: row.record, uploadName: getUploadName(id), signal: run.signal,
    deps: { converter: browserConverterDeps() },
  };
}

/** The accepted state an export may carry, or null when there is nothing to embed. */
function acceptedOf(meta: UploadMetaState): (UploadMetaState & { metadata: IconMetadata }) | null {
  return meta.state === "accepted" && meta.metadata !== null ? meta as UploadMetaState & { metadata: IconMetadata } : null;
}

/**
 * Text the user has not accepted — a missing Icon Name, a failed policy check —
 * is still saved in export.json (2026-11-13), re-validated so the record says
 * what is missing. It is never embedded into the files.
 */
function savedDraftOf(c: ExportSource, meta: UploadMetaState): SavedMetadata | null {
  if (meta.metadata === null) return null;
  const validation = validateUploadMetadata(meta.metadata);
  return {
    metadata: meta.metadata, state: validation.ok ? "generated" : "invalid",
    info: {
      prompt: c.m.prompt, response: meta.response, provider: PROVIDER_NAME, model: c.m.gemini.model,
      requestId: null, usage: meta.usage, validation,
    },
  };
}

/** The metadata block's provenance, when the run carries accepted metadata. */
function metadataInfoOf(c: ExportSource, meta: (UploadMetaState & { metadata: IconMetadata }) | null): ExportRunArgs["metadataInfo"] {
  if (meta === null || meta.validation === null) return null;
  return {
    prompt: c.m.prompt, response: meta.response, provider: PROVIDER_NAME, model: c.m.gemini.model,
    requestId: null, usage: meta.usage, validation: meta.validation,
  };
}
