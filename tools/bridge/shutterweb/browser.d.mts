import type { BrowserNaming } from "../webdriver/browser.mjs";
import type { OpenWindow } from "../webdriver/runs.mjs";
import type { ShutterPage } from "./page.mjs";
type Env = Record<string, string | undefined>;
export const SHUTTER_NAMING: BrowserNaming;
export function shutterHeaded(env?: Env): boolean;
export function shutterProfileDir(env?: Env): string;
export function shutterWebHealth(env?: Env): { ready: boolean; browser: string; headed: boolean; profile: string };
export function openShutterBrowser(env?: Env): ReturnType<OpenWindow<ShutterPage>>;
