import type { CdpConnection } from "./cdp.mjs";
export interface Point { x: number; y: number }
export interface Hands {
  press(key: "Enter" | "Escape" | "Tab" | "Backspace" | "a", modifiers?: number): Promise<void>;
  click(point: Point, options?: { ctrl?: boolean; shift?: boolean }): Promise<void>; away(): Promise<unknown>; up(): Promise<unknown>; write(text: string): Promise<void>;
}
export function createHands(connection: Pick<CdpConnection, "send">, sessionId: string): Hands;
