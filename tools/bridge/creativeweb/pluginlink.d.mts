export interface PluginAnswer { value?: any; wrong?: string }
export interface PluginTask { id?: number; what?: string; [more: string]: unknown }
export interface PluginLink {
  ask(question: { who: string; /** The last task it got. */ last?: number | null; done?: { id: number; value?: unknown; wrong?: string } | null }, gone?: (tell: () => void) => void): Promise<PluginTask>;
  send(job: { what: string; [more: string]: unknown }, ms?: number): Promise<PluginAnswer>;
  noteOld(): void; state(): "here" | "old" | "away"; ready(ms?: number): Promise<boolean>; free(): void; /** What nobody took yet is not given out any more. */ drop(): void; owned(): boolean;
  offer(file: string): string; withdraw(words: readonly string[]): void; fileOf(word: unknown): string | null;
}
export function createPluginLink(options?: { now?: () => number; holdMs?: number; nextMs?: number; clockMs?: number }): PluginLink;
