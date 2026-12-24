// autoregisterstore.ts — the "Automatic register" switch (2026-11-16): register
// templates and artboards after every scan. One owner, kept apart
// from actions/register.ts so the model can read it without importing actions.
import { readKey, writeKey } from "../state/safestorage";

export const AUTO_REGISTER_KEY = "iconSplitter.builder.autoRegister.v1";

export function loadAutoRegister(): boolean {
  return readKey(AUTO_REGISTER_KEY) === "1";
}

export function saveAutoRegister(on: boolean): void {
  writeKey(AUTO_REGISTER_KEY, on ? "1" : "0");
}
