// registerpool.ts — the one engine of every "register what is already in the
// folder" pass (2026-12-24, user: the base icon's passes should be as quick as
// "Register styles"). A folder answers each question with real latency — a
// cloud-synced one most of all — so a pass keeps up to 16 folders in work at
// once, finds each folder once (lib/fs withDirCache) and lists it once, however
// many icons share it. Cancel stops before the next folder, and one folder that
// fails is reported by its pass and never ends the others'.

import { listChildNames, probePath, withDirCache, type DirHandleLike } from "../lib/fs";
import type { RegisterSession } from "./registerprogress";

/** Folders in work at once. */
export const REGISTER_CONCURRENCY = 16;

/** What one folder left behind, for the bar. */
export interface RegisterCounts { registered: number; skipped: number }

export interface FolderJob<T> {
  /** The name the bar shows while this one is read. */
  nameOf: (item: T) => string;
  one: (item: T) => Promise<RegisterCounts>;
  /** This one could not be read: the bar counts it as skipped and the pass goes on. */
  failed: (item: T, error: unknown) => void;
}

/** Runs `job` over every item, many at once, and ends the bar: complete, cancelled or failed. */
export async function eachFolder<T>(bar: RegisterSession, items: readonly T[], job: FolderJob<T>): Promise<void> {
  let next = 0;
  const lane = async () => {
    while (next < items.length && !bar.cancelled()) {
      const item = items[next++];
      bar.reading(job.nameOf(item));
      bar.settled(await countsOf(job, item));
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(REGISTER_CONCURRENCY, items.length) }, lane));
  } catch (error) {
    bar.fail(); // a crashed pass ends its bar; it never spins forever
    throw error;
  }
  bar.finish();
}

async function countsOf<T>(job: FolderJob<T>, item: T): Promise<RegisterCounts> {
  try {
    return await job.one(item);
  } catch (error) {
    job.failed(item, error);
    return { registered: 0, skipped: 1 };
  }
}

/** The folders of one pass: made per pass and dropped with it, so nothing outlives the run it was read for. */
export interface PassFolders {
  /** The picked folder, remembering every sub-folder it has found. */
  root: DirHandleLike;
  /** The names in one folder, asked for once; null when the folder is not there. */
  namesIn: (dirPath: string) => Promise<string[] | null>;
}

export function passFolders(picked: DirHandleLike): PassFolders {
  const root = withDirCache(picked);
  const seen = new Map<string, Promise<string[] | null>>();
  const list = async (dirPath: string) => {
    const dir = await probePath(root, dirPath);
    return dir === null ? null : listChildNames(dir);
  };
  return {
    root,
    namesIn: (dirPath) => {
      const known = seen.get(dirPath) ?? list(dirPath);
      seen.set(dirPath, known);
      return known;
    },
  };
}
