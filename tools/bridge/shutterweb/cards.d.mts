import type { KnownName } from "./names.mjs";
import type { ShutterCard } from "./page.mjs";
export interface SeenFace { text: string; print: number[]; picked: boolean; attention: boolean }
export function createCardBook(known: KnownName[]): { recognize(cards: SeenFace[]): Array<ShutterCard & { half: boolean }>; learn(id: string, name: string): void };
