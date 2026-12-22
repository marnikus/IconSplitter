export interface FakeFile {
  id: string; name: string; title: string; keywords: number; category: string | null; releases: string | null; ai: boolean; included: boolean;
  face?: boolean; looksAi?: boolean; refuse?: boolean; failSave?: boolean; broken?: boolean;
}
export interface FakeFlags {
  autoCategoryMs?: number; captcha?: boolean; signedOutLoads?: number; canSubmit?: boolean; signInPressed?: boolean; answeredCaptcha?: boolean;
  limit?: number; payout?: boolean; noContext?: boolean; deadSubmit?: boolean;
  /** Several files selected: the footer names only the first. */
  shortNames?: boolean;
  /** Saving puts the AI box back on every file. */
  forgetsAi?: boolean;
  /** Signed in = both cookies are there: one that lasts, one that lives only as long as the browser. */
  cookieSignIn?: boolean; signIns?: number;
}
export interface FakeState {
  files: FakeFile[]; flags: FakeFlags; submits: FakeFile[][]; loads: number;
  load(page: number): { files?: FakeFile[]; signedOut?: boolean; total?: number; user?: Record<string, unknown> };
  account(): Record<string, unknown>;
  save(edits: FakeFile[]): string[];
  submit(ids: string[]): { errorIds: string[]; successIds: string[] };
}
export const PAGE: number;
export function fakeFile(n: number, patch?: Partial<FakeFile>): FakeFile;
export function fakeFiles(count: number, patch?: (n: number) => Partial<FakeFile>): FakeFile[];
export function createFakeState(files: FakeFile[], flags?: FakeFlags): FakeState;
