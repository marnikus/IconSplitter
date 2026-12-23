import type { Eyes } from "../webdriver/eyes.mjs";
import type { Hands } from "../webdriver/hands.mjs";
import type { Stage } from "../webdriver/stage.mjs";
import type { ShutterPage } from "./page.mjs";
export interface SightTab { eyes: Eyes; hands: Hands; stage: Stage; address(): Promise<string>; go(): Promise<void>; lookMs?: number; blindMs?: number }
export function sightPage(tab: SightTab, names: string[], origin: string): ShutterPage;
