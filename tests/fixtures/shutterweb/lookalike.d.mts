export const LOOK: string;
export function lookAlike(win: any, server: { flags: any; load(n: number): Promise<any>; save(draft: any): Promise<any>; submit(ids: string[]): Promise<any>; note(what: string): void }): { open(): Promise<void>; state: any };
