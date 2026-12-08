// meterdir.ts — a folder that METERS what a job costs the disk (RULE 8), for the
// rename speed contract (2026-12-08). The browser's File System Access calls each
// cross a process boundary, and a write goes through a temporary copy — so the
// cost of a job is its calls plus the bytes it reads and writes. `movable` gives
// every file the browser's own in-place rename (`handle.move(newName)`), as
// Chrome has it; without it the job must copy.

import type { WritableLike } from "../../src/lib/fs";
import { BinDir, BinFile } from "./binfakefs";
import { FakeDir, type FakeFile } from "./fakefs";

export interface DiskMeter { lookups: number; lists: number; removes: number; writes: number; moves: number; bytesRead: number; bytesWritten: number }

export const newMeter = (): DiskMeter => ({ lookups: 0, lists: 0, removes: 0, writes: 0, moves: 0, bytesRead: 0, bytesWritten: 0 });

/** One number for a job: every call costs 1, every 64 KiB moved through the page costs 1. */
export const diskCost = (m: DiskMeter): number => m.lookups + m.lists + m.removes + m.writes + m.moves + (m.bytesRead + m.bytesWritten) / 65536;

export class MeterDir extends BinDir {
  constructor(name: string, readonly meter: DiskMeter, readonly movable = true) { super(name); }

  private metered(file: FakeFile): FakeFile {
    const f = file as BinFile & { metered?: boolean; move?: (name: string) => Promise<void> };
    if (f.metered === true) return file;
    f.metered = true;
    const read = f.getFile.bind(f), open = f.createWritable.bind(f);
    f.getFile = async () => { this.meter.bytesRead += f.bytes.length; return read(); };
    f.createWritable = async (): Promise<WritableLike> => {
      this.meter.writes += 1;
      const w = await open();
      return { write: async (d: Blob) => { this.meter.bytesWritten += d.size; await w.write(d); }, close: () => w.close() };
    };
    if (this.movable) f.move = async (name: string) => {
      this.meter.moves += 1;
      this.children.delete(f.name);
      f.name = name;
      this.children.set(name, f);
    };
    return file;
  }

  override async getFileHandle(n: string, opts?: { create?: boolean }): Promise<FakeFile> {
    this.meter.lookups += 1;
    return this.metered(await super.getFileHandle(n, opts));
  }

  override async getDirectoryHandle(n: string, opts?: { create?: boolean }): Promise<FakeDir> {
    this.meter.lookups += 1;
    const have = this.children.get(n);
    if (have instanceof FakeDir || opts?.create !== true) return super.getDirectoryHandle(n, opts);
    const made = new MeterDir(n, this.meter, this.movable);
    this.children.set(n, made);
    return made;
  }

  override async *entries(): AsyncIterableIterator<[string, FakeDir | FakeFile]> {
    this.meter.lists += 1;
    yield* super.entries();
  }

  override async removeEntry(n: string, opts?: { recursive?: boolean }): Promise<void> {
    this.meter.removes += 1;
    return super.removeEntry(n, opts);
  }
}
