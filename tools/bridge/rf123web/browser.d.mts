import type { BrowserNaming } from "../webdriver/browser.mjs";
import type { OpenWindow } from "../webdriver/runs.mjs";
import type { Rf123Page } from "./page.mjs";
type Env = Record<string, string | undefined>;
export const RF123_NAMING: BrowserNaming;
export function rf123Headed(env?: Env): boolean;
export function rf123ProfileDir(env?: Env): string;
export function rf123WebHealth(env?: Env): { ready: boolean; browser: string; headed: boolean; profile: string };
export function openRf123Browser(env?: Env): ReturnType<OpenWindow<Rf123Page>>;
