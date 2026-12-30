import type { OpenWindow } from "../webdriver/runs.mjs";
import type { CreativePage } from "./page.mjs";
import type { PluginLink } from "./pluginlink.mjs";
export const NO_PLUGIN: string;
export function openPluginWindow(link: PluginLink, origin: string): ReturnType<OpenWindow<CreativePage>>;
