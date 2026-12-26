// tools/bridge/library/values.mjs — how a request's values become columns (out of db.mjs 2026-12-26).
export const text = (v, fallback = "") => (typeof v === "string" ? v : fallback);
export const orNull = (v) => (typeof v === "string" && v !== "" ? v : null);
export const doc = (v) => (v === null || v === undefined ? null : JSON.stringify(v));
export const undoc = (v) => (v === null || v === undefined ? null : JSON.parse(v));
