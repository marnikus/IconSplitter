import type { BrowserNaming } from "../webdriver/browser.mjs";
import type { OpenWindow } from "../webdriver/runs.mjs";
import type { CreativePage } from "./page.mjs";
type Env = Record<string, string | undefined>;
export const CREATIVE_NAMING: BrowserNaming;
export function creativeHeaded(env?: Env): boolean;
export function creativeProfileDir(env?: Env): string;
export function creativeWebHealth(env?: Env): { ready: boolean; browser: string; headed: boolean; profile: string };
export function openCreativeBrowser(env?: Env): ReturnType<OpenWindow<CreativePage>>;
