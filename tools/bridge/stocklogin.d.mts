type Env = Record<string, string | undefined>;
export const STOCK_PAGES: readonly string[];
/** A normal Chrome on the stock profile: nothing that lets a program drive it. */
export function loginArgs(profileDir: string, pages?: readonly string[]): string[];
export function loginProfile(argv: string[], env?: Env, ask?: () => Promise<string | null>): Promise<string>;
export function quietArgs(args: string[]): string[];
/** Whether Chrome keeps browser-lifetime logins of this profile when its window is closed. */
export function keepsLogins(profileDir: string): boolean;
export function keepLogins(profileDir: string, env?: Env): Promise<boolean>;
