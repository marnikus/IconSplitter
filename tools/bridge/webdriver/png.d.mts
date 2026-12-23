export type Rgb = [number, number, number];
export interface Pixels { width: number; height: number; at(x: number, y: number): Rgb }
export function decodePng(file: Buffer): Pixels;
