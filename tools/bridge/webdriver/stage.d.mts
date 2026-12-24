import type { CdpConnection } from "./cdp.mjs";
export interface Stage { fit(): Promise<boolean>; grow(): Promise<boolean>; normal(): Promise<boolean> }
export function createStage(connection: Pick<CdpConnection, "send">, sessionId: string): Stage;
