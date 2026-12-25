// ftpactions.ts — Stock FTPS/SFTP/ESP preset mutations, local-only credential
// actions, Getty OAuth2 PKCE browser sign-in, and connection/staging test.

import { useMemo, useRef } from "react";
import type { DirHandleLike } from "../lib/fs";
import {
  checkBridgeEspOAuthStatus, startBridgeEspOAuth, testBridgeFtps, type BridgeTestResult,
} from "../lib/stockupload/bridgeclient";
import { testBridgeGettyWeb } from "../lib/stockupload/gettywebclient";
import type { ExtraCredentials, FtpCredentials } from "../lib/stockupload/credvault";
import {
  addCustomStockPreset, patchStockPreset, removeStockPreset,
  resetBuiltinStockPreset, toggleTargetPreset,
} from "../lib/stockupload/presets";
import type { FtpProtocol, StockFtpPreset, StockPresetState, UploadFormatKey } from "../lib/stockupload/types";
import { probeEspStageFolder } from "./espstage";
import { clearFtpCredentials, readFtpCredentials, saveFtpCredentials } from "./keystore";
import { setStockPresetState } from "./presetstore";

export interface FtpTestStatus {
  busy: boolean;
  ok: boolean | null;
  note: string;
  certSha256: string | null;
  /** The server has no encryption; the sign-in was not sent. */
  noTls?: boolean;
}

export interface StockFtpActions {
  selectPreset: (id: string) => void;
  addPreset: (name: string) => void;
  deletePreset: (id: string) => void;
  resetBuiltin: (id: string) => void;
  updatePreset: (id: string, patch: Partial<StockFtpPreset>) => void;
  toggleTarget: (id: string) => void;
  setFormat: (key: UploadFormatKey, enabled: boolean) => void;
  saveCreds: (presetId: string, username: string, password: string, extra?: ExtraCredentials) => Promise<boolean>;
  forgetCreds: (presetId: string) => Promise<void>;
  testConnection: (presetId: string) => Promise<void>;
  authorizeEspOAuth: (presetId: string) => Promise<void>;
  trustPinnedCert: (presetId: string, sha256: string) => void;
  /** The user lets this stock's sign-in travel readable: plain FTP from now on, tried at once. */
  allowPlainFtp: (presetId: string) => void;
}

export interface FtpCtx {
  presetState: StockPresetState;
  bridgeUrl: string;
  rootRef: { current: DirHandleLike | null };
  say: (msg: string, err?: boolean) => void;
  setCredSaved: (presetId: string, saved: boolean) => void;
  setTestStatus: (s: FtpTestStatus) => void;
}

async function performSaveCreds(c: FtpCtx, presetId: string, creds: FtpCredentials): Promise<boolean> {
  const outcome = await saveFtpCredentials(presetId, creds);
  if (outcome === "empty") {
    c.say("Enter credentials (or Getty API Key) before saving — empty fields never overwrite saved credentials", true);
    return false;
  }
  c.setCredSaved(presetId, true);
  const msg = outcome === "device"
    ? "Credentials saved locally on this device only"
    : "Credentials kept in local session memory only";
  c.say(msg, outcome === "session");
  return true;
}

function protocolSuccessLabel(preset: StockFtpPreset): string {
  if (preset.protocol === "getty-web") return "Signed in to the Getty / iStock contributor site in a background browser";
  if (preset.protocol === "esp-https") return "Connected & authenticated via Getty ESP HTTPS (port 443)";
  if (preset.protocol === "sftp") return "Connected & authenticated via SFTP (SSH port 22)";
  return preset.protocol === "ftp" ? "Connected & signed in over FTP (not encrypted)" : "Connected & authenticated via FTPS";
}

function protocolShortName(preset: StockFtpPreset): string {
  if (preset.protocol === "getty-web") return "Getty web upload";
  if (preset.protocol === "esp-https") return "Getty ESP HTTPS";
  if (preset.protocol === "ftp") return "FTP";
  return preset.protocol === "sftp" ? "SFTP" : "FTPS";
}

async function performTestEspStage(c: FtpCtx, preset: StockFtpPreset): Promise<void> {
  const res = await probeEspStageFolder(c.rootRef.current, preset.remoteDir);
  const note = res.ok
    ? `Getty ESP batch folder ready (${res.relBase}/) — click Upload to stage paired EPS + JPG + getty_esp_metadata.csv`
    : res.reason;
  c.setTestStatus({ busy: false, ok: res.ok, note, certSha256: null });
  c.say(note, !res.ok);
}

async function performTestGettyWeb(c: FtpCtx, preset: StockFtpPreset, creds: FtpCredentials): Promise<void> {
  c.setTestStatus({ busy: true, ok: null, note: `Signing in to ${preset.host}/contribute in a background browser…`, certSha256: null });
  const res = await testBridgeGettyWeb(c.bridgeUrl, preset, creds);
  const note = (res.ok ? protocolSuccessLabel(preset) : res.reason).trim() || "Getty web sign-in failed";
  c.setTestStatus({ busy: false, ok: res.ok, note, certSha256: null });
  c.say(note, !res.ok);
}

/** The encryption failed before the sign-in was sent, at a stock that does not promise any: the user may choose plain FTP. */
function mayGoPlain(preset: StockFtpPreset, res: BridgeTestResult): boolean {
  if (res.ok || (preset.template !== "123rf" && preset.template !== "custom")) return false;
  return res.code === "no-tls" || (res.code === "cert" && res.serverCertSha256 === null);
}

/** What a failed or finished connection test says; a server without encryption gets its own words. */
function testNoteOf(preset: StockFtpPreset, res: BridgeTestResult): Pick<FtpTestStatus, "note" | "noTls"> {
  if (res.ok) return { note: protocolSuccessLabel(preset) };
  if (!mayGoPlain(preset, res)) return { note: res.reason.trim() || "Connection failed" };
  return { noTls: true, note: `${preset.host} has no working encrypted connection. Your user name and password were not sent; over plain FTP they would travel readable.` };
}

async function performTestWithPreset(c: FtpCtx, preset: StockFtpPreset): Promise<void> {
  if (preset.protocol === "esp-batch") {
    await performTestEspStage(c, preset);
    return;
  }
  const creds = await readFtpCredentials(preset.id);
  if (creds === null) {
    const missing = preset.protocol === "esp-https"
      ? "Save your Getty ESP API Key locally first."
      : preset.protocol === "getty-web"
        ? "Save the Getty contributor e-mail or account ID and password locally first."
        : "Save local credentials first before testing.";
    c.setTestStatus({ busy: false, ok: false, note: missing, certSha256: null });
    c.say(missing, true);
    return;
  }
  if (preset.protocol === "getty-web") {
    await performTestGettyWeb(c, preset, creds);
    return;
  }
  const protoLabel = protocolShortName(preset);
  c.setTestStatus({ busy: true, ok: null, note: `Connecting to ${preset.host}:${preset.port} over ${protoLabel}…`, certSha256: null });
  const res = await testBridgeFtps(c.bridgeUrl, preset, creds);
  const said = testNoteOf(preset, res);
  // Only a certificate problem is solved by trusting the certificate: no such offer after any other failure.
  const certSha256 = !res.ok && res.code === "cert" ? res.serverCertSha256 : null;
  c.setTestStatus({ busy: false, ok: res.ok, certSha256, ...said });
  c.say(said.note, !res.ok);
}

async function pollOAuthCompletion(c: FtpCtx, state: string): Promise<void> {
  for (let i = 0; i < 60; i += 1) {
    const st = await checkBridgeEspOAuthStatus(c.bridgeUrl, state);
    if (st.authorized) {
      const msg = "Getty OAuth2 authorized — click Test connection or Upload";
      c.setTestStatus({ busy: false, ok: true, note: msg, certSha256: null });
      c.say(msg, false);
      return;
    }
    if (st.error) {
      c.setTestStatus({ busy: false, ok: false, note: st.error, certSha256: null });
      c.say(st.error, true);
      return;
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
}

async function performAuthorizeEspOAuth(c: FtpCtx, presetId: string): Promise<void> {
  const preset = c.presetState.presets.find((p) => p.id === presetId);
  if (!preset) return;
  const creds = await readFtpCredentials(preset.id);
  if (!creds?.apiKey) {
    const msg = "Save your Getty API Key locally first before starting OAuth2 sign-in.";
    c.setTestStatus({ busy: false, ok: false, note: msg, certSha256: null });
    c.say(msg, true);
    return;
  }
  const started = await startBridgeEspOAuth(c.bridgeUrl, preset, creds);
  if (!started.ok) {
    c.setTestStatus({ busy: false, ok: false, note: started.reason, certSha256: null });
    c.say(started.reason, true);
    return;
  }
  window.open(started.authorizeUrl, "_blank", "noopener,noreferrer");
  c.setTestStatus({ busy: true, ok: null, note: "Complete Getty / iStock sign-in in the opened browser tab…", certSha256: null });
  void pollOAuthCompletion(c, started.state);
}

/** Getty protocol switches also move host/port/path to that transport's endpoint. */
const GETTY_PROTOCOL_ENDPOINTS: Partial<Record<FtpProtocol, Pick<StockFtpPreset, "host" | "port" | "remoteDir">>> = {
  "esp-https": { host: "api.gettyimages.com", port: 443, remoteDir: "/esp/submission/v1/submission_batches" },
  "esp-batch": { host: "esp.gettyimages.com", port: 443, remoteDir: "/_getty_esp_batches" },
  "getty-web": { host: "esp.gettyimages.com", port: 443, remoteDir: "/contribute" },
};

function enrichGettyProtocolPatch(cur: StockFtpPreset | undefined, patch: Partial<StockFtpPreset>): Partial<StockFtpPreset> {
  const gettyTemplate = cur?.template === "getty-images" || cur?.template === "getty-web";
  if (!cur || !gettyTemplate || !patch.protocol || patch.protocol === cur.protocol) return patch;
  const endpoint = GETTY_PROTOCOL_ENDPOINTS[patch.protocol];
  return endpoint ? { ...endpoint, ...patch } : patch;
}

function buildPresetListCrud(ref: { current: FtpCtx }): Pick<
  StockFtpActions, "selectPreset" | "addPreset" | "deletePreset" | "resetBuiltin"
> {
  return {
    selectPreset: (id) => {
      const st = ref.current.presetState;
      if (st.presets.some((p) => p.id === id)) setStockPresetState({ ...st, activePresetId: id });
      ref.current.setTestStatus({ busy: false, ok: null, note: "", certSha256: null });
    },
    addPreset: (name) => {
      setStockPresetState(addCustomStockPreset(ref.current.presetState, name));
      ref.current.say(`Added stock FTP preset "${name.trim() || "Custom Stock"}"`);
    },
    deletePreset: (id) => {
      setStockPresetState(removeStockPreset(ref.current.presetState, id));
      void clearFtpCredentials(id);
      ref.current.setCredSaved(id, false);
    },
    resetBuiltin: (id) => {
      const next = resetBuiltinStockPreset(ref.current.presetState, id);
      setStockPresetState(next);
      const label = next.presets.find((p) => p.id === id)?.name ?? "Stock";
      ref.current.say(`${label} settings restored to defaults`);
    },
  };
}

function buildPresetFieldOps(ref: { current: FtpCtx }): Pick<
  StockFtpActions, "updatePreset" | "toggleTarget" | "setFormat" | "trustPinnedCert" | "allowPlainFtp"
> {
  const patchAndTest = (id: string, patch: Partial<StockFtpPreset>, said: string) => {
    const next = patchStockPreset(ref.current.presetState, id, patch);
    setStockPresetState(next);
    ref.current.say(said);
    const updated = next.presets.find((p) => p.id === id);
    if (updated) void performTestWithPreset({ ...ref.current, presetState: next }, updated);
  };
  return {
    updatePreset: (id, patch) => {
      const cur = ref.current.presetState.presets.find((p) => p.id === id);
      setStockPresetState(patchStockPreset(ref.current.presetState, id, enrichGettyProtocolPatch(cur, patch)));
    },
    toggleTarget: (id) => setStockPresetState(toggleTargetPreset(ref.current.presetState, id)),
    setFormat: (key, enabled) => {
      const st = ref.current.presetState;
      setStockPresetState({ ...st, formats: { ...st.formats, [key]: enabled } });
    },
    trustPinnedCert: (id, sha256) => patchAndTest(id, { tlsPolicy: "pinned", pinnedCertSha256: sha256 }, "Pinned server SHA-256 fingerprint"),
    allowPlainFtp: (id) => patchAndTest(id, { protocol: "ftp", port: ref.current.presetState.presets.find((p) => p.id === id)?.port }, "This stock now uses FTP without encryption"),
  };
}

export function useStockFtpActions(ctx: FtpCtx): StockFtpActions {
  const ref = useRef(ctx);
  ref.current = ctx;
  return useMemo(() => ({
    ...buildPresetListCrud(ref),
    ...buildPresetFieldOps(ref),
    saveCreds: (presetId, username, password, extra) =>
      performSaveCreds(ref.current, presetId, { username, password, ...extra }),
    forgetCreds: async (presetId) => {
      await clearFtpCredentials(presetId);
      ref.current.setCredSaved(presetId, false);
      ref.current.say("Local credentials removed from this device");
    },
    testConnection: async (presetId) => {
      const preset = ref.current.presetState.presets.find((p) => p.id === presetId);
      if (preset) await performTestWithPreset(ref.current, preset);
    },
    authorizeEspOAuth: (presetId) => performAuthorizeEspOAuth(ref.current, presetId),
  }), []);
}
