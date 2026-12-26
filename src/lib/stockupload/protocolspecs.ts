// protocolspecs.ts — which connection fields a transport has, and its usual port
// (moved out of presets.ts, 2026-12-26).

import type { FtpProtocol } from "./types";

export interface ProtocolFieldSpec {
  usesTls: boolean;
  usesSshHostKey: boolean;
  defaultPort: number;
  unencryptedWarning: boolean;
}

const PROTOCOL_SPECS: Record<FtpProtocol, ProtocolFieldSpec> = {
  "esp-batch": { usesTls: false, usesSshHostKey: false, defaultPort: 443, unencryptedWarning: false },
  "ftps-explicit": { usesTls: true, usesSshHostKey: false, defaultPort: 21, unencryptedWarning: false },
  sftp: { usesTls: false, usesSshHostKey: true, defaultPort: 22, unencryptedWarning: false },
  "esp-https": { usesTls: true, usesSshHostKey: false, defaultPort: 443, unencryptedWarning: false },
  "getty-web": { usesTls: true, usesSshHostKey: false, defaultPort: 443, unencryptedWarning: false },
  "creative-web": { usesTls: true, usesSshHostKey: false, defaultPort: 443, unencryptedWarning: false },
  "ftps-implicit": { usesTls: true, usesSshHostKey: false, defaultPort: 990, unencryptedWarning: false },
  ftp: { usesTls: false, usesSshHostKey: false, defaultPort: 21, unencryptedWarning: true },
};

export function presetFieldsOf(protocol: FtpProtocol): ProtocolFieldSpec {
  return PROTOCOL_SPECS[protocol];
}
