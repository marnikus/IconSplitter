// One inventory/resource/coverage policy for the isolated full-system test harness.
import { availableParallelism, totalmem } from "node:os";

export const NATIVE_TESTS: string[] = [
  "tests/algo_efficiency.test.ts", "tests/split_speed.test.ts", "tests/batch_perf_regression.test.tsx",
  "tests/real_grid_image.test.ts", "tests/fs.test.ts",
];

// Measured CPU-bound geometry; don't move general DOM suites into fresh threads.
export const GEOMETRY_TESTS: string[] = [
  "tests/upload_centred_fit.test.ts", "tests/upload_auto_repair.test.ts",
  "tests/harness_geometry_isolation_a.test.ts", "tests/harness_geometry_isolation_b.test.ts",
];

/** Avoid Vitest 5's implicit single worker on 2 CPUs without oversubscribing low-memory hosts. */
/**
 * Up to 6 CPUs the cap stays 4 (measured on 2-vCPU hosts: more oversubscribes). A bigger machine gets up to 6,
 * two cores left free (2026-12-01, 12 cores / 128 GiB: 4 workers 87 s; 6 workers 69–75 s with the same failures
 * every run; 8 workers 61–101 s and timing tests started to fail — faster on a quiet run, not reliably).
 */
export function mainWorkerBudget(cpus = availableParallelism(), memoryBytes = totalmem()): number {
  const memorySlots = Math.floor(memoryBytes * 0.75 / (768 * 1024 ** 2));
  const cap = cpus <= 6 ? 4 : Math.min(6, cpus - 2);
  return Math.max(1, Math.min(cap, cpus, memorySlots));
}

export function harnessProjects() {
  return [
    { extends: true as const, test: { name: "main", include: ["tests/**/*.test.{ts,tsx}"], exclude: [...NATIVE_TESTS, ...GEOMETRY_TESTS],
      pool: "vmThreads" as const, isolate: true } },
    { extends: true as const, test: { name: "geometry", include: GEOMETRY_TESTS, pool: "threads" as const,
      isolate: true, sequence: { groupOrder: 1 } } },
    { extends: true as const, test: { name: "native", include: NATIVE_TESTS, pool: "threads" as const,
      isolate: true, maxWorkers: 1, sequence: { groupOrder: 2 } } },
  ];
}

export const coveragePolicy = {
  provider: "istanbul" as const,
  include: ["src/lib/**"],
  reporter: ["text", "json-summary"],
  thresholds: { lines: 80 },
};
