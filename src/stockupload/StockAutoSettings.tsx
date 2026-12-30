// StockAutoSettings.tsx — the settings of ONE stock in the window ⏱ Auto upload: when to
// look, when to upload what, when to submit, what would go now, and the stock's own
// answers (Adobe: category, AI box and its statements; Shutterstock: folder, category and
// how the robot works the page; 123RF: folder and what its "Proceed" agrees to; Creative Market: the fewest icons of a
// sheet, and the card with its prices, AI answer and Publish; no folder on 🗄 Database).
import type { ReactNode } from "react";
import { libraryMode, useLibraryMode } from "../state/librarymode";
import { files } from "./adobewords";
import { factoryOf, hasFolder, type AutoDraft, type AutoField } from "./autodraft";
import { MOST_ICONS } from "../lib/stockupload/creativeprices";
import { autoSiteOf, isDirect, MAX_TIMES, parseWhole, type AutoDoc, type AutoStockId } from "./automodel";
import { useAutoForecast } from "./autoplan";
import { icons, type AutoForecast } from "./autowords";
import { useCreativeSettings } from "./creativesettings";
import { products } from "./creativewords";
import type { UploadFactory } from "./factorymodel";
import { AdobeAnswers, AdobeTerms, useAdobeAnswers } from "./StockAdobeAnswers";
import StockAutoTimes from "./StockAutoTimes";
import StockCreativeSettings from "./StockCreativeSettings";
import StockRf123Terms from "./StockRf123Terms";
import { ShutterAnswers, useShutterAnswers } from "./StockShutterAnswers";
import type { StockUploadApi } from "./useStockUpload";

export interface StockSettingsProps {
  g: StockUploadApi; doc: AutoDoc; draft: AutoDraft;
  /** The factories of this stock, and the folder that is open now. */
  factories: readonly UploadFactory[]; open: string;
  edit: (patch: Partial<AutoDraft>) => void;
}
type P = StockSettingsProps;

function NumberField({ p, name, step, children }: { p: P; name: AutoField; step: number; children: ReactNode }) {
  return (
    <label className="stock-auto-field">
      {children}
      <input type="number" min={step} step={step} className="svg-input" data-testid={`stock-auto-${name}`} aria-label={name} value={p.draft[name]} onChange={(e) => p.edit({ [name]: e.target.value })} />
    </label>
  );
}

function FactoryChoice({ p }: { p: P }) {
  const chosen = factoryOf(p.draft, p.factories);
  return (
    <select className="svg-input stock-auto-factory" data-testid="stock-auto-factory" aria-label="Factory" value={chosen} onChange={(e) => p.edit({ factoryId: e.target.value })}>
      {chosen === "" && <option value="">— choose —</option>}
      {p.factories.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
    </select>
  );
}

/** Its own folder, or the one that is open now. On 🗄 Database there is none to choose. */
function FolderChoice({ p }: { p: P }) {
  const database = useLibraryMode() === "database";
  if (database) return <span data-testid="stock-auto-from-database"> from the database</span>;
  const names = [...new Set([p.draft.folder, p.doc.settings.folder, p.open])].filter((name) => name !== "");
  return (
    <>
      {" "}from the folder{" "}
      <select className="svg-input stock-auto-factory" data-testid="stock-auto-folder" aria-label="Folder" value={p.draft.folder} onChange={(e) => p.edit({ folder: e.target.value })}>
        {p.draft.folder === "" && <option value="">— no folder is open —</option>}
        {names.map((name) => <option key={name} value={name}>{name}</option>)}
      </select>
    </>
  );
}

/** A shop has no review to look at: the clock alone says when. */
function DirectRules({ p }: { p: P }) {
  return (
    <ol className="stock-auto-rules">
      <li><NumberField p={p} name="every" step={0.25}>Every</NumberField> hours run the factory <FactoryChoice p={p} /> <NumberField p={p} name="times" step={1}>{null}</NumberField> time(s)<FolderChoice p={p} />.</li>
      <li><NumberField p={p} name="icons" step={1}>Take only sheets with at least</NumberField> icons (1 = also single icons).</li>
      <li>One sheet = one product, finished in the same run. The first upload starts when you turn it on.</li>
    </ol>
  );
}

function Rules({ p }: { p: P }) {
  const { short, tab, review, takesIn } = autoSiteOf(p.doc.stock);
  return (
    <ol className="stock-auto-rules">
      <li><NumberField p={p} name="every" step={0.25}>Look at {short}’s <b>{review}</b> every</NumberField> hours.</li>
      <li>
        <NumberField p={p} name="below" step={1}>When fewer than</NumberField> files are there, run the factory <FactoryChoice p={p} />{" "}
        <NumberField p={p} name="times" step={1}>{null}</NumberField> time(s){hasFolder(p.doc.stock) && <FolderChoice p={p} />}.
      </li>
      <li><NumberField p={p} name="wait" step={0.25}>After</NumberField> hours {takesIn === true
        ? <>let {short} take the files out of its FTP folder and wait until they are in <b>{tab}</b>. Then submit <b>all</b> files in it.</>
        : <>look at <b>{tab}</b>. When the uploaded files are there, submit <b>all</b> files in it.</>}</li>
      <li>Then look at <b>{review}</b> again as before.</li>
    </ol>
  );
}

/** What is asked of the factory; `times` null = something it needs is not said yet. */
function wishOf({ doc: { stock }, draft }: P, factoryId: string) {
  const minIcons = isDirect(stock) ? parseWhole(draft.icons, MOST_ICONS) : 0;
  return { stock, factoryId, minIcons: minIcons ?? 0, times: factoryId === "" || minIcons === null ? null : parseWhole(draft.times, MAX_TIMES) };
}

function forecastText(stock: AutoStockId, { problem, icons: n, files: of }: AutoForecast): string {
  if (problem !== null) return `Nothing can be uploaded now: ${problem}`;
  return `One upload would now ${isDirect(stock) ? `make ${products(n)}` : `add ${files(of)} (${icons(n)})`}, drawn at random by the factory.`;
}

function Forecast({ p }: { p: P }) {
  const factoryId = factoryOf(p.draft, p.factories), away = p.draft.folder !== "" && p.draft.folder !== p.open;
  const wish = wishOf(p, factoryId), forecast = useAutoForecast(p.g, away ? { ...wish, times: null } : wish);
  if (away && libraryMode() === "database") return null; // the list is being read
  if (away) return <p className="svg-warning" data-testid="stock-auto-forecast">The folder “{p.draft.folder}” is not open now: it waits until you open it in the Upload tab.</p>;
  if (forecast === null) return null;
  return <p className={forecast.problem !== null ? "svg-warning" : "stock-auto-forecast"} data-testid="stock-auto-forecast">{forecastText(p.doc.stock, forecast)}</p>;
}

function AdobeConsent() {
  return (
    <>
      <AdobeAnswers {...useAdobeAnswers()} />
      <AdobeTerms intro="Turned on, it uploads and submits again and again without asking. You confirm, for all these files and in your own name, what Adobe’s window asks:" />
    </>
  );
}

function ShutterConsent() {
  return (
    <>
      <ShutterAnswers {...useShutterAnswers()} />
      <p className="stock-adobe-terms" data-testid="stock-auto-shutter-terms">Turned on, it uploads and submits again and again without asking: everything in tab Not submitted goes, also files you put there yourself.</p>
    </>
  );
}

const Rf123Consent = () => (
  <StockRf123Terms intro="Turned on, it uploads and submits again and again without asking: everything in 123RF’s FTP folder and in tab Draft goes, also files you put there yourself." />
);

function CreativeConsent() {
  const { finish } = useCreativeSettings();
  return (
    <>
      <StockCreativeSettings />
      <p className="stock-adobe-terms" data-testid="stock-auto-creative-terms">
        Turned on, it makes products in your shop again and again without asking, at these prices: {finish === "publish" ? <b>on sale at once</b> : <b>saved as draft, not on sale</b>}. For a title that is too long for the shop, Gemini writes a short one: only the words of the title go there.
      </p>
    </>
  );
}

const CONSENT: Readonly<Record<AutoStockId, () => ReactNode>> = { "adobe-stock": AdobeConsent, shutterstock: ShutterConsent, "123rf": Rf123Consent, "creative-market": CreativeConsent };

export default function StockAutoSettings(p: StockSettingsProps) {
  const { stock, state } = p.doc, { short, name } = autoSiteOf(stock), Consent = CONSENT[stock];
  const asks = stock === "adobe-stock" ? "its “are you a human” question" : "a question it may ask";
  return (
    <section className="stock-auto-settings" aria-label={`Settings for ${name}`} data-testid="stock-auto-settings" data-stock={stock}>
      {isDirect(stock) ? <DirectRules p={p} /> : <Rules p={p} />}
      <StockAutoTimes draft={p.draft} edit={p.edit} />
      <Forecast p={p} />
      <p className="svg-note">Keep this page and the helper running; other tabs of the app may be used. {short}’s sign-in and {asks} still need you: the bar at the top says so, and nothing is sent until then. After 3 failures in a row it turns itself off.</p>
      <Consent />
      {state.last !== null && <small className={`stock-auto-last${state.last.err ? " is-error" : ""}`} data-testid="stock-auto-settings-last">Last, {new Date(state.last.at).toLocaleString()}: {state.last.text}</small>}
    </section>
  );
}
