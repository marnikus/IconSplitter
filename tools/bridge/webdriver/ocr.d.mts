export interface Box { x: number; y: number; w: number; h: number }
export interface SeenWord extends Box { text: string }
export interface SeenLine extends SeenWord { words: SeenWord[] }
export interface Reader { read(png: string, scale?: number): Promise<SeenLine[]>; stop(): void; maxSide: number }
export function canRead(platform?: string): boolean;
export function createReader(spawnFn?: (...args: any[]) => any): Reader;
