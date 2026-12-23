import type { AdobeReading } from "./page.mjs";
export interface PageKit { tileEls(): Element[]; panelIds(): string[]; [name: string]: any }
export function pageKit(): PageKit;
export function servedState(): { total: number | null; blocked: "limit" | "payout" | null };
export const READ_HELPERS: Array<(...args: any[]) => unknown>;
export function readPage(kit: PageKit): Omit<AdobeReading, "onAdobe">;
export function pressSignIn(kit: PageKit): boolean;
export function selectAll(kit: PageKit): "done" | "pressed" | "added";
export function selectOne(kit: PageKit, index: number): boolean;
export function setCategory(kit: PageKit, value: string): boolean;
export function setNoPeople(kit: PageKit): boolean;
export function toggleAi(kit: PageKit): boolean;
export function setTitle(kit: PageKit, arg: { id: string; title: string }): boolean;
export function pressSave(kit: PageKit): boolean;
export function pressSubmit(kit: PageKit): boolean;
