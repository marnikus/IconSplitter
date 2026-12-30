import type { PluginLink } from "./pluginlink.mjs";
export function siteOrigin(env?: Record<string, string | undefined>): string;
export function isPluginCall(origin: string | undefined, url: string): boolean;
export function isPluginAsk(url: string | undefined): boolean;
export function isPluginRoute(url: string): boolean;
export function pluginRoutes(link: PluginLink): (req: any, res: any, url: string, tools: any) => any;
