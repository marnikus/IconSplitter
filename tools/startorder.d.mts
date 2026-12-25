import type { Plugin } from "vite";
export function tooEarly(order: readonly string[], importsOf: (id: string) => readonly string[]): string[] | null;
export function startOrderPlugin(): Plugin;
