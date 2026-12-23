export interface FakeFile {
  id: string; name: string; title: string; keywords: number; category: string | null; releases: string | null; ai: boolean; included: boolean;
  face?: boolean; looksAi?: boolean; refuse?: boolean; failSave?: boolean; broken?: boolean;
}
export interface FakeFlags {
  autoCategoryMs?: number; captcha?: boolean; signedOutLoads?: number; canSubmit?: boolean; signInPressed?: boolean; answeredCaptcha?: boolean;
  limit?: number; payout?: boolean; noContext?: boolean; deadSubmit?: boolean;
  /** Signed in = both cookies are there: one that lasts, one that lives only as long as the browser. */
  cookieSignIn?: boolean; signIns?: number;
  /** Tab "Not accepted": Adobe opens another tab first; its component cannot be read; the old file stays shown while the next one loads. */
  elsewhereLoads?: number; noReact?: boolean; keepsOld?: boolean; oldCopy?: boolean; wordCause?: boolean;
}
export interface FakeDeclined { id: string; name: string; title: string; date: number; cause: number; label: string; noThumb?: boolean; silent?: boolean }
export interface FakeState {
  files: FakeFile[]; flags: FakeFlags; submits: FakeFile[][]; loads: number;
  load(page: number): { files?: FakeFile[]; signedOut?: boolean; total?: number; user?: Record<string, unknown> };
  account(): Record<string, unknown>;
  save(edits: FakeFile[]): string[];
  submit(ids: string[]): { errorIds: string[]; successIds: string[] };
  notAccepted: FakeDeclined[]; asked: string[];
  /** Files in tab "In review"; a submit adds to it. */
  inReview: number;
  review(page: number): { files?: Array<{ id: string }>; total?: number; signedOut?: boolean };
  declined(page: number): { files?: Array<Partial<FakeDeclined>>; total?: number; signedOut?: boolean; elsewhere?: boolean };
  reason(id: string): { cause: number; label: string } | null;
}
export const PAGE: number;
export function fakeFile(n: number, patch?: Partial<FakeFile>): FakeFile;
export function fakeFiles(count: number, patch?: (n: number) => Partial<FakeFile>): FakeFile[];
export function fakeDeclinedFile(n: number, patch?: Partial<FakeDeclined>): FakeDeclined;
export function fakeDeclinedFiles(count: number, patch?: (n: number) => Partial<FakeDeclined>): FakeDeclined[];
export function createFakeState(files: FakeFile[], flags?: FakeFlags): FakeState;
