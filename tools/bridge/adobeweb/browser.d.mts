import type { BrowserNaming } from "../webdriver/browser.mjs";
import type { AdobeOpen } from "./run.mjs";
type Env = Record<string, string | undefined>;
export const ADOBE_NAMING: BrowserNaming;
export function adobeProfileDir(env?: Env): string;
export function adobeHeaded(env?: Env): boolean;
export function adobeOrigin(env?: Env): string;
export function adobeWebHealth(env?: Env): { ready: boolean; browser: string; headed: boolean; profile: string };
export function openAdobeBrowser(env?: Env): ReturnType<AdobeOpen>;
