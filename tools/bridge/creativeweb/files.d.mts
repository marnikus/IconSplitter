export interface FileBox { clear(): void; put(name: unknown, data: Uint8Array, idle?: boolean): string | null; pathOf(token: unknown): string | null }
export function fileName(raw: unknown): string | null;
export function createFileBox(root?: string, now?: () => number): FileBox;
