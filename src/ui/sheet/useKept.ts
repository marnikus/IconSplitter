// useKept.ts — what was drawn stays until the next one is there: a scan reads every file again, and a grid of hundreds
// must not go blank for it.
import { useRef } from "react";

export function useKept<T>(value: T | null): T | null {
  const kept = useRef(value);
  if (value !== null) kept.current = value;
  return kept.current;
}
