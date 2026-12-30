// StockAutoSettings.tsx — the settings of ONE stock in the window ⏱ Auto upload: when to
// look, when to upload what, when to submit, what would go now, and the stock's own
// answers (Adobe: category, AI box and its statements; Shutterstock: folder, category and
// how the robot works the page; 123RF: folder and what its "Proceed" agrees to; no folder on 🗄 Database).
import type { ReactNode } from "react";
import { libraryMode, useLibraryMode } from "../state/librarymode";
import { files } from "./adobewords";
import { factoryOf, hasFolder, type AutoDraft, type AutoField } from "./autodraft";
import { autoSiteOf, MAX_TIMES, parseWhole, type AutoDoc, type AutoStockId } from "./automodel";
import { useAutoForecast } from "./autoplan";
import { icons } from "./autowords";
import type { UploadFactory } from "./factorymodel";
import { AdobeAnswers, AdobeTerms, useAdobeAnswers } from "./StockAdobeAnswers";
import StockAutoTimes from "./StockAutoTimes";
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

function Forecast({ p }: { p: P }) {
  const factoryId = factoryOf(p.draft, p.factories), away = p.draft.folder !== "" && p.draft.folder !== p.open;
  const forecast = useAutoForecast(p.g, { stock: p.doc.stock, factoryId, times: factoryId === "" || away ? null : parseWhole(p.draft.times, MAX_TIMES) });
  if (away && libraryMode() === "database") return null; // the list is being read
  if (away) return <p className="svg-warning" data-testid="stock-auto-forecast">The folder “{p.draft.folder}” is not open now: it waits until you open it in the Upload tab.</p>;
  if (forecast === null) return null;
  const text = forecast.problem !== null ? `Nothing can be uploaded now: ${forecast.problem}` : `One upload would now add ${files(forecast.files)} (${icons(forecast.icons)}), drawn at random by the factory.`;
  return <p className={forecast.problem !== null ? "svg-warning" : "stock-auto-forecast"} data-testid="stock-auto-forecast">{text}</p>;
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

const CONSENT: Readonly<Record<AutoStockId, () => ReactNode>> = { "adobe-stock": AdobeConsent, shutterstock: ShutterConsent, "123rf": Rf123Consent };

export default function StockAutoSettings(p: StockSettingsProps) {
  const { stock, state } = p.doc, { short, name } = autoSiteOf(stock), Consent = CONSENT[stock];
  const asks = stock === "adobe-stock" ? "its “are you a human” question" : "a question it may ask";
  return (
    <section className="stock-auto-settings" aria-label={`Settings for ${name}`} data-testid="stock-auto-settings" data-stock={stock}>
      <Rules p={p} />
      <StockAutoTimes draft={p.draft} edit={p.edit} />
      <Forecast p={p} />
      <p className="svg-note">Keep this page and the helper running; other tabs of the app may be used. {short}’s sign-in and {asks} still need you: the bar at the top says so, and nothing is sent until then. After 3 failures in a row it turns itself off.</p>
      <Consent />
      {state.last !== null && <small className={`stock-auto-last${state.last.err ? " is-error" : ""}`} data-testid="stock-auto-settings-last">Last, {new Date(state.last.at).toLocaleString()}: {state.last.text}</small>}
    </section>
  );
}
