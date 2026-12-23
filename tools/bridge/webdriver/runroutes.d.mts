export function parsedBody(text: unknown): Record<string, any> | null;
export function runRoutes(runs: unknown, base: string, starts: Record<string, (text: unknown) => { ok: true; want: any } | { ok: false; reason: string }>, maxBody?: number): (req: any, res: any, url: string, tools: { readBody: any; json: any }) => Promise<any>;
