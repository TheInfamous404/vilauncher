import { create } from "zustand"
import { appendBenchmarks, type BenchmarkRun } from "./benchmarks"

// Session memory only: no backend actions, filesystem writes or persisted settings.
export const useBenchmarks = create<{
  runs: BenchmarkRun[]
  add(runs: BenchmarkRun[]): void
  clear(): void
}>((set) => ({
  runs: [],
  add: (runs) => set((s) => ({ runs: appendBenchmarks(s.runs, runs) })),
  clear: () => set({ runs: [] }),
}))
