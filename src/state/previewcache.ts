// previewcache.ts — records the app can make again (Batch's split previews, the
// Upload tab's last scan), kept by the helper instead of the browser (2026-12-24,
// tools/bridge/library/cache.mjs; docs/current/sor/state-database.md). They are
// not in the library database: it keeps no pictures and is backed up every day.
// Never needed: a helper that does not answer means "none kept", nothing fails.
// What an older version left in the browser's own database moves along once.
import { idbClear, idbGetAll, idbGetAllKeys } from "../batch/store";
import { ask } from "../lib/library/client";
import { databaseUrl } from "./dbstate";

const send = <T>(route: string, body: unknown) => ask<T>(`/library/cache/${route}`, body, databaseUrl());

export async function putCached(store: string, key: string, value: unknown): Promise<boolean> {
  return (await send("put", { store, key, text: JSON.stringify(value) })).ok;
}

const parsed = (text: string | null): unknown => { try { return JSON.parse(text ?? "null") as unknown; } catch { return null; } };

const moves = new Map<string, Promise<void>>();
/** One store of the browser's database, emptied into the helper's cache; it stays where it is when that fails. */
function moveOver(store: string): Promise<void> {
  const move = moves.get(store) ?? (async () => {
    const keys = await idbGetAllKeys(store).catch(() => []);
    if (keys.length === 0) return;
    const values = await idbGetAll<unknown>(store).catch(() => []);
    for (let i = 0; i < keys.length; i++) if (!await putCached(store, keys[i], values[i])) return;
    await idbClear(store).catch(() => false);
  })();
  moves.set(store, move);
  return move;
}

export async function cachedOne(store: string, key: string): Promise<unknown> {
  await moveOver(store);
  const got = await send<{ text: string | null }>("get", { store, key });
  return got.ok ? parsed(got.value.text) : null;
}

/** Every record whose name begins so; "" = all. */
export async function cachedAll(store: string, prefix: string): Promise<unknown[]> {
  await moveOver(store);
  const got = await send<{ texts: string[] }>("list", { store, prefix });
  return got.ok ? got.value.texts.map(parsed) : [];
}

export async function clearCached(store: string, prefix: string): Promise<void> {
  await send("remove", { store, prefix });
}
