// useSvgGen.ts — Generate SVG orchestration (RULE 2/4/5/24).
// Thin on purpose: the rules live in tested modules — discovery in svg/sources,
// pair-file IO in svg/svgfiles + selection/pairstore, validation in lib/svgvalidate, versioning in
// lib/svgfile, the run in svg/runner, lists in lib/svglist, the review decision
// in svg/reviewact and the row model in svg/rowmodel. This file owns only the
// wiring: one reducer for the model (svg/statemodel), one context object for
// the actions (svg/ctx + svg/actions), and the flat API the panel reads.

import { usePasteOverwriteBinding } from "./pasteoverwrite";
import { useVersionRemoveBinding } from "./versionremove";
import { useRef } from "react";
import { fsSupported } from "../batch/picker";
import { loadConfig, loadConnections, loadPrompt, loadPresets } from "./promptstore";
import { loadSvgPrefs } from "./prefsstore";
import { useSvgCtx } from "./ctx";
import { useSvgModel, type SvgModel, type ViewPrefs } from "./statemodel";
import { useSvgActions, type SvgActions, type SvgCtx } from "./actions";
import { useInflightRecovery, type Recovery } from "./recovery";

/** What the panel sees: the model plus every action, flattened (RULE 24). */
export type SvgGenApi = SvgModel & SvgActions & {
  supported: boolean;
  provider: string;
  /** The rows of the list; `visible` is the same but for the small preview (svg/ctx.ts useShown). */
  listed: SvgCtx["listed"];
  visible: SvgCtx["visible"];
  checked: string[];
  activeId: string | null;
  header: "none" | "some" | "all";
  affected: string[];
  totals: SvgCtx["totals"];
  /** Requests the current selection becomes at the effective per-request size. */
  requests: number;
  refs: SvgCtx["refs"];
  dispatch: SvgCtx["dispatch"];
  /** The status line (a result, or a refusal with `true`). */
  say: SvgCtx["say"];
  /** What the last session left in flight; nothing is ever resent on its own. */
  recovery: Recovery;
};

export function useSvgGen(): SvgGenApi {
  const bootRef = useRef<Boot | null>(null);
  if (bootRef.current === null) bootRef.current = loadBoot();
  const boot = bootRef.current;
  const [model, dispatch] = useSvgModel(boot.config, boot.prompt, boot.prefs, { presets: boot.presets, conns: boot.connections });
  const ctx = useSvgCtx(model, dispatch);
  const actions = useSvgActions(ctx);
  useVersionRemoveBinding(ctx); // 🗑 on version chips (2026-11-16)
  usePasteOverwriteBinding(ctx); // Paste in a preview's corner (2026-11-17)
  const recovery = useInflightRecovery(model.rows, ctx.setRowsFn, actions.requestGenerate);
  const { listed, visible, checked, activeId, header, affected, totals, provider, requests, refs, say } = ctx;
  return {
    ...model, ...actions, supported: fsSupported(), provider, listed, visible,
    checked, activeId, header, affected, totals, requests, refs, dispatch, recovery, say,
  };
}

interface Boot {
  config: ReturnType<typeof loadConfig>;
  connections: ReturnType<typeof loadConnections>;
  prompt: string;
  prefs: ViewPrefs;
  presets: ReturnType<typeof loadPresets>;
}

/** Values the tab opens with, read once from local storage (RULE 6). */
function loadBoot(): Boot {
  const prefs = loadSvgPrefs();
  const view: ViewPrefs = { thumb: prefs.thumbHeight, providerOpen: prefs.providerOpen, bg: prefs.previewBg, stroke: prefs.previewStroke };
  return { config: loadConfig(), connections: loadConnections(), prompt: loadPrompt(), prefs: view, presets: loadPresets() };
}
