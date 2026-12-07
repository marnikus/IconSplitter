// tightdir.ts — a folder at Windows' path limit (RULE 8). `room` is how many
// characters a file NAME may still take: the rest of the 259 is the folder's own
// path. The real browser refuses there in two places, and both are modelled:
// (1) opening or creating `<name>` longer than the room — "A requested file or
// directory could not be found…"; (2) WRITING a name that was created — the
// write goes through a temporary `<name>.crswap` twin, 7 characters longer, and
// the file stays behind EMPTY (the user's folders, 2026-12-08: 15 such files).

import type { WritableLike } from "../../src/lib/fs";
import { BinDir } from "./binfakefs";
import type { FakeDir, FakeFile } from "./fakefs";

export const GONE = "A requested file or directory could not be found at the time an operation was processed.";
const TWIN = ".crswap".length;

/** As the browser throws it: a DOMException there IS an Error (its message reaches the row); happy-dom's is not. */
export const refusal = (message: string, name: string): Error => Object.assign(new Error(message), { name });
export const gone = (): Error => refusal(GONE, "NotFoundError");

export class TightDir extends BinDir {
  constructor(name: string, public room: number) { super(name); }

  override async getFileHandle(n: string, opts?: { create?: boolean }): Promise<FakeFile> {
    if (n.length > this.room) throw gone();
    const file = await super.getFileHandle(n, opts);
    const guarded = file as FakeFile & { tight?: boolean };
    if (guarded.tight === true) return file;
    guarded.tight = true;
    const write = file.createWritable.bind(file);
    file.createWritable = async (): Promise<WritableLike> => {
      if (n.length + TWIN > this.room) throw gone();
      return write();
    };
    return file;
  }
}

/** A pair folder whose `export` folder — whenever it is made — can hold names of `room` characters. */
export class DeepPairDir extends BinDir {
  constructor(name: string, public room: number) { super(name); }

  override async getDirectoryHandle(n: string, opts?: { create?: boolean }): Promise<FakeDir> {
    if (n !== "export" || this.children.has(n) || opts?.create !== true) return super.getDirectoryHandle(n, opts);
    const made = new TightDir(n, this.room);
    this.children.set(n, made);
    return made;
  }
}
