// useBuilderComputed.ts — the read-only projection from scan + config + checked
// ids to the library, layout, repository and the composition that gets exported.
import { useMemo, useSyncExternalStore } from "react";
import { categoriesOf, filterAssets, profilesOf } from "../lib/svgBuilder/assets";
import { ALL_STYLES, allowedAssets, isStyledIcon, styleLabel, styleOptions } from "../lib/svgBuilder/iconstyles";
import { multiText } from "../lib/multifilter";
import { computeLayout } from "../lib/svgBuilder/layout";
import { composeSheet } from "../lib/svgBuilder/compose";
import type { BuilderIconAsset, BuilderProfile, SheetDocument, SheetLayout } from "../lib/svgBuilder/types";
import { builderAuditLine } from "./discovery";
import { createAssetRepository, type AssetRepository } from "./repository";
import { useIconIndex, type IconIndexView } from "./useIconIndex";
import { placedOnly } from "../lib/svgBuilder/slots";
import type { BuilderModel } from "./model";
import { previewedArtboards } from "./artboardview";
import { useTextSubset } from "./textsubset";
import { useLoadSvgTexts } from "./useLoadSvgTexts";
import { previewDemand } from "./previewdemand";

/** How many library icons the template pictures draw from. */
const TEMPLATE_SAMPLE = 64;
import { cellsIn, idsOf } from "../lib/svgBuilder/artboardcells";
import { artboardIcons, pendingUse as pendingOf } from "../lib/svgBuilder/artboards";

export interface BuilderComputed extends IconIndexView {
  /** Icons on artboards whose use is not saved yet, per icon (artboards.ts `pendingUse`). */
  pendingUse: ReadonlyMap<string, number>;
  /** The library icons every template picture draws (a stable sample, 2026-11-15). */
  templateSampleIds: readonly string[];
  /** Every library icon id (pictures wait only for icons the library has). */
  knownIds: ReadonlySet<string>;
  /** Every approved icon (names, saved artboards, pruning) — never narrowed by the style filter. */
  assets: readonly BuilderIconAsset[];
  /** The icons the STYLES filter allows in sheets (2026-11-23): what the library lists and every pick draws from. */
  pickable: readonly BuilderIconAsset[];
  /** The STYLES dropdown's [value, label] options, and what it says now. */
  styleOptions: ReadonlyArray<readonly [string, string]>;
  styleSummary: string;
  /** The library has icons of a registered style (Colored wiggle …): their own settings show (2026-11-23). */
  hasStyled: boolean;
  visibleAssets: readonly BuilderIconAsset[];
  categories: readonly string[];
  profiles: readonly BuilderProfile[];
  layout: SheetLayout;
  repository: AssetRepository | null;
  document: SheetDocument | null;
  auditLine: string;
}

export function useBuilderComputed(
  model: BuilderModel, placedIds: readonly string[], patch: (value: Partial<BuilderModel>) => void,
): BuilderComputed {
  const rawAssets = model.discovery?.assets;
  const assets = useMemo(() => rawAssets ?? [], [rawAssets]);
  const styles = useStyleFilter(assets, model.prefs.styles);
  const categories = useMemo(() => categoriesOf(assets), [assets]);
  const profiles = useMemo(() => profilesOf(assets), [assets]);
  // 🗄 Database: the group filter; the folder's categories and a remembered pick of one are 📁 Folders' (2026-12-30)
  const { query, group: picked, category: chosen } = model.listView, category = model.libraryRepo === null ? chosen : "All", group = model.libraryRepo === null ? "all" : picked;
  const visibleAssets = useMemo(() => filterAssets(styles.pickable, query, category, group), [styles.pickable, query, category, group]);
  const layout = useMemo(() => computeLayout(model.config), [model.config]);
  // Database mode: the icons are read from the helper's database, whatever folder is open (2026-12-18)
  const repository = useMemo(() => model.libraryRepo ?? (model.root === null ? null : createAssetRepository(model.root, assets)),
    [model.libraryRepo, model.root, assets]);
  const { document, templateSampleIds } = useStageDocument({ model, placedIds, patch, assets, sample: styles.pickable, layout, repository });
  const auditLine = useMemo(() => model.discovery === null ? "No approved assets scanned yet"
    : builderAuditLine(model.discovery, model.libraryRepo !== null), [model.discovery, model.libraryRepo]);
  const indexView = useIconIndex(assets, model.discovery?.index, { placed: placedIds, locked: model.lockedIds, textWeight: model.recipe.textWeight });
  // The open artboard counts with what its stage shows now, saved or not (2026-11-14: edits are a draft until saved).
  const cells = useMemo(() => cellsIn(model.templates), [model.templates]);
  const pendingUse = useMemo(() => pendingOf(model.artboards.map((a) => (a.id === model.editingArtboardId ? { ...a, placedIds: [...placedIds] } : a)),
    (a) => (a.id === model.editingArtboardId ? placedIds.length : cells(a))), [model.artboards, model.editingArtboardId, placedIds, cells]);
  const knownIds = idsOf(assets);
  return { assets, ...styles, visibleAssets, categories, profiles, layout, repository, document, auditLine, pendingUse, templateSampleIds, knownIds, ...indexView };
}

/** The STYLES filter over the library (2026-11-23): the allowed icons, the dropdown's options and its summary. */
function useStyleFilter(assets: readonly BuilderIconAsset[], want: BuilderModel["prefs"]["styles"]) {
  const pickable = useMemo(() => allowedAssets(assets, want), [assets, want]);
  const options = useMemo(() => styleOptions(assets, want), [assets, want]);
  const styleSummary = useMemo(() => multiText(want, ALL_STYLES, styleLabel) || "All styles", [want]);
  const hasStyled = useMemo(() => assets.some((a) => isStyledIcon(a.id)), [assets]);
  return { pickable, styleOptions: options, styleSummary, hasStyled };
}

interface StageArgs {
  model: BuilderModel; placedIds: readonly string[]; patch: (value: Partial<BuilderModel>) => void;
  assets: readonly BuilderIconAsset[]; sample: readonly BuilderIconAsset[]; layout: SheetLayout; repository: AssetRepository | null;
}

/**
 * The icon texts to load (the stage's, the listed artboards' and the template
 * sample's) and the stage's composed sheet — recomposed only when the stage's
 * own icons change (2026-11-15, performance).
 */
function useStageDocument({ model, placedIds, patch, assets, sample, layout, repository }: StageArgs) {
  const realIds = useMemo(() => placedOnly(placedIds), [placedIds]);
  // the list's AND the stage strip's pictures (2026-11-26): after a folder change only these icons are read again
  // …and of those only the pictures mounted now (2026-12-16, previewdemand.ts): a list of 750 artboards reads the icons of its first rows, not all 3 000
  const wanted = useSyncExternalStore(previewDemand.subscribe, previewDemand.wanted, previewDemand.wanted);
  const shownIcons = useMemo(() => previewedArtboards(model, wanted).flatMap(artboardIcons), [model.templates, model.templateSel, model.artboards, model.artboardFilter, model.discovery, model.editingTemplateId, model.editingArtboardId, wanted]); // eslint-disable-line react-hooks/exhaustive-deps
  // Template pictures draw a STABLE sample of the (style-allowed) library: changing the stage's icons never redraws them all.
  const templateSampleIds = useMemo(() => (model.templates.length === 0 ? [] : sample.slice(0, TEMPLATE_SAMPLE).map((a) => a.id)), [sample, model.templates.length]);
  const stageIds = useMemo(() => withHero(realIds, model.config.banner.heroIconId), [realIds, model.config.banner.heroIconId]);
  const needed = useMemo(() => [...new Set([...stageIds, ...shownIcons, ...templateSampleIds])], [stageIds, shownIcons, templateSampleIds]);
  useLoadSvgTexts(repository, needed, model.svgTexts, patch);
  const stageTexts = useTextSubset(stageIds, model.svgTexts);
  const ready = realIds.every((id) => stageTexts[id] !== undefined);
  const document = useMemo(() => repository === null || !ready ? null : composeSheet({
    config: model.config, layout, assets, placedIds, svgTexts: stageTexts, metadata: model.metadata,
  }), [repository, ready, model.config, layout, assets, placedIds, stageTexts, model.metadata]);
  return { document, templateSampleIds };
}

/** The banner's chosen hero icon is read like a placed icon. */
function withHero(placedIds: readonly string[], heroId: string | null): readonly string[] {
  return heroId === null || placedIds.includes(heroId) ? placedIds : [...placedIds, heroId];
}
