export type Rgb = [number, number, number];
export interface Pixels { width: number; height: number; at(x: number, y: number): Rgb; piece(box: { x: number; y: number; width: number; height: number }): Buffer }
export function decodePng(file: Buffer): Pixels;
