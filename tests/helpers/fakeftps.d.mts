export const FAKE_FTPS_CERT_SHA256: string;

export interface FakeFtpsServer {
  host: string;
  port: number;
  uploaded: Map<string, Uint8Array>;
  getLogins: () => number;
  /** Every command the server was told, in order, without its argument. */
  commands: string[];
  close: () => Promise<void>;
}

export function startFakeFtpsServer(opts?: {
  username?: string;
  password?: string;
  /** The line breaks in the middle of these files (counted from 1). */
  dropOnStor?: number[];
  /** false = a server that knows plain FTP only. */
  encryption?: boolean;
  /** Commands the server answers with 500, as if it had never heard of them. */
  unknown?: string[];
  /** The folders it has; left out = it opens any. */
  folders?: string[];
}): Promise<FakeFtpsServer>;
