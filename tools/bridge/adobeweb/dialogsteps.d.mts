import type { AdobeDialog } from "./page.mjs";
import type { PageKit } from "./steps.mjs";
export function readDialog(kit: PageKit): AdobeDialog;
export function tickTerm(kit: PageKit): boolean;
export function pressContinue(kit: PageKit): boolean;
export function tickAllFinal(kit: PageKit): boolean;
export function dropFaces(kit: PageKit): boolean;
export function pressFinal(kit: PageKit, count: number): boolean;
export function closeDialog(kit: PageKit): boolean;
