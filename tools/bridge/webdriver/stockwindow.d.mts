import type { BrowserNaming } from "./browser.mjs";
import type { CdpConnection } from "./cdp.mjs";
import type { OpenWindow } from "./runs.mjs";
type Env = Record<string, string | undefined>;
export interface StockSite<Page> {
  naming: BrowserNaming; origin: string; host: string; tabFile: string; headed: boolean; profileDir: string;
  pageFor(connection: CdpConnection, sessionId: string): Page;
}
export function gettyProfileDir(env: Env, headed: boolean): string | null;
export function stockOrigin(asked: string | undefined, real: string): string;
export function openStockWindow<Page>(site: StockSite<Page>, env?: Env): ReturnType<OpenWindow<Page>>;
