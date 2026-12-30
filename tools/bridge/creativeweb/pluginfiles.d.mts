export const PLUGIN_ID: string;
export const PLUGIN_ORIGIN: string;
export function stepsScript(): string;
export function pluginFiles(helper: string, site: string): { files: Record<string, string>; build: string };
export function pluginDir(port: number, env?: Record<string, string | undefined>): string;
export function writePlugin(dir: string, files: Record<string, string>): void;
