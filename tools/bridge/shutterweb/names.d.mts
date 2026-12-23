export interface KnownName { name: string; folded: string }
export function fold(text: string): string;
export function distance(a: string, b: string, most: number): number;
export function knownNames(names: string[]): KnownName[];
export function nameOfTitle(text: string, known: KnownName[]): string | null;
export function nameOfCard(text: string, known: KnownName[]): string | null;
export function isWhole(text: string): boolean;
