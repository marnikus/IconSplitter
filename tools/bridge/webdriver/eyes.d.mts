import type { CdpConnection } from "./cdp.mjs";
import type { Reader, SeenLine } from "./ocr.mjs";
import type { Rgb } from "./png.mjs";
export interface Picture { width: number; height: number; ratio?: number; lines: SeenLine[]; at(x: number, y: number): Rgb }
export interface Tile { left: number; wide: number; own: [number, number]; top: number; tall: number }
export interface Eyes { look(cut?: number | null, scale?: number): Promise<Picture>; stop(): void }
export const SIZES: readonly number[];
export function tilesOf(size: { width: number; height: number }, cut: number | null, high?: number): Tile[];
export function createEyes(connection: Pick<CdpConnection, "send">, sessionId: string, reader?: Reader, high?: number): Eyes;
