import type { CdpConnection } from "./cdp.mjs";
export interface Stage { fit(display?: number): Promise<boolean>; grow(): Promise<boolean>; normal(): Promise<boolean>; zoom(): number }
export function createStage(connection: Pick<CdpConnection, "send">, sessionId: string): Stage;
